"""Storage-path validation for private receipt images.

The AI backend never accepts a caller-supplied URL. It only signs an object
that lives in the private ``receipts`` bucket under the caller's group folder,
after size/type metadata, owner identity and actual image bytes have been
checked. The frontend persists the durable object path, not a signed URL, in
``expense.receipt_image_url``.
"""

from __future__ import annotations

import re
import uuid

from fastapi import HTTPException, status
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import supabase

RECEIPTS_BUCKET = "receipts"
MAX_RECEIPT_BYTES = 5 * 1024 * 1024
ALLOWED_RECEIPT_MIME_TYPES = frozenset(
    {"image/jpeg", "image/png", "image/webp"}
)
_RECEIPT_PATH_RE = re.compile(
    r"^(?P<group_id>[0-9a-fA-F-]{36})/"
    r"[0-9a-fA-F-]{36}\.(?:jpg|jpeg|png|webp)$"
)


async def require_receipt_owner(db: AsyncSession, path: str, actor: uuid.UUID) -> None:
    """Use provider-owned columns; Storage's info response omits the owner."""
    result = await db.execute(text("""
        select coalesce(to_jsonb(o)->>'owner_id', to_jsonb(o)->>'owner')
          from storage.objects o where o.bucket_id = 'receipts' and o.name = :receipt_path
        """), {"receipt_path": path})
    row = result.one_or_none()
    if row is None:
        raise HTTPException(404, "Receipt image not found.")
    if row[0] != str(actor):
        raise HTTPException(403, "Receipt image belongs to another user.")


def validate_receipt_path(path: str, group_id: uuid.UUID) -> str:
    """Accept only ``<group_id>/<uuid>.<image-ext>`` object names."""

    if not isinstance(path, str):
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="Invalid receipt path.",
        )
    match = _RECEIPT_PATH_RE.fullmatch(path)
    if not match:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="Invalid receipt path.",
        )
    try:
        path_group = uuid.UUID(match.group("group_id"))
    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="Invalid receipt path.",
        ) from exc
    if path_group != group_id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Receipt does not belong to this group.",
        )
    return path


def _metadata_value(info: dict, *names: str) -> object:
    metadata = info.get("metadata") or {}
    for name in names:
        if name in info and info[name] is not None:
            return info[name]
        if name in metadata and metadata[name] is not None:
            return metadata[name]
    return None


def _matches_image_signature(data: bytes, mimetype: str) -> bool:
    if mimetype == "image/jpeg":
        return data.startswith(b"\xff\xd8\xff")
    if mimetype == "image/png":
        return data.startswith(b"\x89PNG\r\n\x1a\n")
    if mimetype == "image/webp":
        return len(data) >= 12 and data[:4] == b"RIFF" and data[8:12] == b"WEBP"
    return False


def validate_receipt_object(path: str, owner_id: uuid.UUID | None) -> None:
    """Check metadata, real bytes and optional object ownership.

    ``owner_id`` is supplied when an unbound receipt is being analyzed/attached.
    Viewing an already attached receipt only needs group membership plus the
    attachment check performed by the API layer.
    """

    bucket = supabase.storage.from_(RECEIPTS_BUCKET)
    info = bucket.info(path)
    if not isinstance(info, dict) or not info:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Receipt image not found.",
        )

    size = _metadata_value(info, "size")
    mimetype = _metadata_value(info, "mimetype", "content_type", "contentType")
    try:
        size_int = int(size)  # type: ignore[arg-type]
    except (TypeError, ValueError) as exc:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="Receipt image metadata is invalid.",
        ) from exc
    if size_int <= 0 or size_int > MAX_RECEIPT_BYTES:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="Receipt image must be between 1 byte and 5 MiB.",
        )
    if mimetype not in ALLOWED_RECEIPT_MIME_TYPES:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="Receipt image must be JPEG, PNG, or WebP.",
        )
    if owner_id is not None:
        owner = _metadata_value(info, "owner")
        if owner is None or str(owner).lower() != str(owner_id).lower():
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Receipt image belongs to another user.",
            )

    try:
        data = bucket.download(path)
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Receipt image could not be read.",
        ) from exc
    if not isinstance(data, (bytes, bytearray)) or len(data) != size_int:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="Receipt image size does not match its metadata.",
        )
    if not _matches_image_signature(bytes(data), str(mimetype)):
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="Receipt image content does not match its declared type.",
        )


def create_receipt_signed_url(
    path: str,
    group_id: uuid.UUID,
    expires_in: int = 300,
    owner_id: uuid.UUID | None = None,
) -> str:
    """Return a fresh short-lived signed URL for an authorized receipt path."""

    validate_receipt_path(path, group_id)
    validate_receipt_object(path, owner_id)
    response = supabase.storage.from_(RECEIPTS_BUCKET).create_signed_url(
        path, expires_in
    )
    signed_url = response.get("signedURL") or response.get("signedUrl")
    if not signed_url:
        raise RuntimeError("Storage did not return a signed receipt URL.")
    return signed_url
