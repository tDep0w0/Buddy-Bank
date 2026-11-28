import base64
import binascii
import re
import uuid
from typing import Any

from sqlalchemy import text
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import supabase

AVATARS_BUCKET = "avatars"
MAX_AVATAR_BYTES = 5 * 1024 * 1024


async def authentication(email: str, password: str):
    try:
        supabase.auth.sign_in_with_password(
            {
                "email": email,
                "password": password,
            }
        )
        return True
    except Exception:
        return False


async def search_user(user_id: str, q: str, table: str = "user"):
    query = q.lower()
    users = (
        supabase.table(table)
        .select("id, realname, username, image_url")
        .neq("id", user_id)
        .or_(f"username.ilike.%{query}%,realname.ilike.%{query}%")
        .limit(20)
        .execute()
        .data
        or []
    )

    friends = (
        supabase.table("friend")
        .select("user1_id, user2_id")
        .or_(f"user1_id.eq.{user_id},user2_id.eq.{user_id}")
        .execute()
        .data
        or []
    )

    friend_ids = set()
    for f in friends:
        friend_ids.add(f["user1_id"])
        friend_ids.add(f["user2_id"])
    friend_ids.discard(user_id)

    requests = (
        supabase.table("friend_request")
        .select("sender_id, receiver_id, status")
        .or_(f"sender_id.eq.{user_id},receiver_id.eq.{user_id}")
        .eq("status", "pending")
        .execute()
        .data
        or []
    )

    outgoing_ids: set[str] = set()
    incoming_ids: set[str] = set()
    for r in requests:
        if r["sender_id"] == user_id:
            outgoing_ids.add(r["receiver_id"])
        elif r["receiver_id"] == user_id:
            incoming_ids.add(r["sender_id"])

    for user in users:
        uid = user["id"]

        if uid in friend_ids:
            user["status"] = "friend"
        elif uid in outgoing_ids:
            user["status"] = "pending_outgoing"
        elif uid in incoming_ids:
            user["status"] = "pending_incoming"
        else:
            user["status"] = "normal"

    return users


def _name_from_email(email: str | None) -> str:
    base = (email or "user").split("@", 1)[0].lower()
    base = re.sub(r"[^a-z0-9_]", "", base)[:20] or "user"
    if len(base) < 3:
        base = (base + "user")[:3]
    return base


class UsernameConflict(Exception):
    pass


async def upsert_profile(
    user_id: uuid.UUID,
    email: str | None,
    payload: dict[str, Any],
    db: AsyncSession,
    *,
    bootstrap: bool = False,
) -> dict[str, Any]:
    """Claim an exact username using the unique constraint, never a precheck."""
    fields = ("username", "realname", "image_url")
    changes = [field for field in fields if field in payload and (field == "image_url" or payload[field] is not None)]
    columns = "id, username, realname, image_url"
    read = text(f'SELECT {columns} FROM public."user" WHERE id = :id')
    fallback = _name_from_email(email)
    explicit = payload.get("username")
    values = {
        "id": user_id,
        "realname": payload.get("realname") or (email or fallback)[:80],
        "image_url": payload.get("image_url"),
    }
    # Null update fields leave the existing name/username intact. `image_url`
    # is nullable so the caller may explicitly clear the avatar.
    if bootstrap or not changes:
        existing = (await db.execute(read, values)).mappings().first()
        if existing:
            return dict(existing)
    elif "username" not in changes:
        assignments = ", ".join(f"{field} = :{field}" for field in changes)
        existing = (await db.execute(text(
            f'UPDATE public."user" SET {assignments} WHERE id = :id RETURNING {columns}'
        ), values)).mappings().first()
        if existing:
            return dict(existing)

    if explicit is not None and not bootstrap:
        assignments = ", ".join(f"{field} = excluded.{field}" for field in changes)
        on_conflict = f"ON CONFLICT (id) DO UPDATE SET {assignments}"
    else:
        on_conflict = "ON CONFLICT DO NOTHING"

    # Use a stable readable suffix, then fresh suffixes if already occupied.
    # The UUID segment is kept intact even when an email prefix is long.
    candidates = [explicit] if explicit is not None else [
        f"{fallback[:11]}_{suffix}" for suffix in (user_id.hex[:12], *(uuid.uuid4().hex[:12] for _ in range(4)))
    ]
    for username in candidates:
        values["username"] = username
        try:
            row = (await db.execute(text(
                f'INSERT INTO public."user" ({columns}) VALUES (:id, :username, :realname, :image_url) '
                f'{on_conflict} RETURNING {columns}'
            ), values)).mappings().first()
        except IntegrityError as exc:
            if explicit is not None and getattr(exc.orig, "sqlstate", None) == "23505":
                raise UsernameConflict from exc
            raise
        if row:
            return dict(row)
        # Another request may have inserted this identity while we waited.
        if not bootstrap and changes:
            assignments = ", ".join(f"{field} = :{field}" for field in changes)
            found = (await db.execute(text(
                f'UPDATE public."user" SET {assignments} WHERE id = :id RETURNING {columns}'
            ), values)).mappings().first()
        else:
            found = (await db.execute(read, values)).mappings().first()
        if found:
            return dict(found)
    raise UsernameConflict


def ensure_avatars_bucket() -> None:
    """Create the public avatar bucket on first use if it is missing."""

    for bucket in supabase.storage.list_buckets():
        bucket_id = getattr(bucket, "id", None)
        if bucket_id == AVATARS_BUCKET:
            return
    supabase.storage.create_bucket(AVATARS_BUCKET, options={"public": True})


async def upload_avatar(user_id: uuid.UUID, data_url: str) -> str:
    """Store a base64 image in the avatar bucket and return its public URL."""

    match = re.match(
        r"^data:(image/[a-zA-Z0-9.+-]+);base64,(.+)$", data_url, re.DOTALL
    )
    if not match:
        raise ValueError("Invalid image data URL")

    content_type = match.group(1).lower()
    try:
        image_bytes = base64.b64decode(match.group(2), validate=True)
    except (binascii.Error, ValueError) as exc:
        raise ValueError("Invalid image data") from exc

    if not image_bytes:
        raise ValueError("Image is empty")
    if len(image_bytes) > MAX_AVATAR_BYTES:
        raise ValueError("Image is too large (max 5 MB)")

    ext = {
        "image/jpeg": "jpg",
        "image/jpg": "jpg",
        "image/png": "png",
        "image/webp": "webp",
    }.get(content_type, "jpg")

    ensure_avatars_bucket()
    path = f"{user_id}/{uuid.uuid4().hex}.{ext}"
    supabase.storage.from_(AVATARS_BUCKET).upload(
        path,
        image_bytes,
        file_options={"content-type": content_type, "x-upsert": "true"},
    )
    return supabase.storage.from_(AVATARS_BUCKET).get_public_url(path)
