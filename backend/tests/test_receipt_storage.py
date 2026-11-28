from types import SimpleNamespace
from unittest.mock import Mock
from uuid import UUID

import pytest
from fastapi import HTTPException

from app.services import ai_service, receipt_storage

GROUP = UUID("22222222-2222-4222-8222-222222222222")
ACTOR = UUID("11111111-1111-4111-8111-111111111111")
PATH = f"{GROUP}/99999999-9999-4999-8999-999999999999.jpg"
JPEG_BYTES = b"\xff\xd8\xff" + b"x" * 1021


@pytest.fixture
def fake_bucket(monkeypatch):
    bucket = SimpleNamespace(
        info=Mock(
            return_value={
                "metadata": {"size": 1024, "mimetype": "image/jpeg"},
                "owner": str(ACTOR),
            }
        ),
        download=Mock(return_value=JPEG_BYTES),
        create_signed_url=Mock(
            return_value={"signedURL": "http://storage.local/signed"}
        ),
    )
    monkeypatch.setattr(
        receipt_storage.supabase.storage, "from_", Mock(return_value=bucket)
    )
    return bucket


def _sign(fake_bucket, path=PATH, actor=ACTOR, expires_in=300):
    """Sign an unbound receipt during scan/attach (ownership required)."""

    return receipt_storage.create_receipt_signed_url(
        path, GROUP, expires_in, owner_id=actor
    )


def _view_sign(fake_bucket, path=PATH, expires_in=300):
    """Sign an attached receipt for any current group member."""

    return receipt_storage.create_receipt_signed_url(path, GROUP, expires_in)


def test_create_signed_url_checks_owner_bytes_and_uses_private_bucket(fake_bucket):
    assert _sign(fake_bucket) == "http://storage.local/signed"
    fake_bucket.info.assert_called_once_with(PATH)
    fake_bucket.download.assert_called_once_with(PATH)
    fake_bucket.create_signed_url.assert_called_once_with(PATH, 300)


def test_signed_url_is_regenerated_per_request_with_short_ttl(fake_bucket):
    fake_bucket.create_signed_url.side_effect = [
        {"signedURL": "http://storage.local/first"},
        {"signedURL": "http://storage.local/second"},
    ]
    assert _sign(fake_bucket) == "http://storage.local/first"
    assert _sign(fake_bucket) == "http://storage.local/second"
    assert fake_bucket.create_signed_url.call_count == 2
    assert fake_bucket.create_signed_url.call_args.args == (PATH, 300)


def test_viewing_attached_receipt_does_not_require_object_ownership(fake_bucket):
    fake_bucket.info.return_value = {
        "metadata": {"size": 1024, "mimetype": "image/jpeg"},
        "owner": str(UUID(int=0)),
    }

    assert _view_sign(fake_bucket) == "http://storage.local/signed"


@pytest.mark.parametrize(
    "info",
    [
        {"metadata": {"size": receipt_storage.MAX_RECEIPT_BYTES + 1, "mimetype": "image/jpeg"}, "owner": str(ACTOR)},
        {"metadata": {"size": 1024, "mimetype": "text/html"}, "owner": str(ACTOR)},
        {"metadata": {"size": "bad", "mimetype": "image/jpeg"}, "owner": str(ACTOR)},
        {"metadata": {"size": 1024, "mimetype": "image/jpeg"}, "owner": str(UUID(int=0))},
        {"metadata": {"size": 1024, "mimetype": "image/jpeg"}},
        {},
    ],
)
def test_create_signed_url_rejects_bad_metadata_or_owner(fake_bucket, info):
    fake_bucket.info.return_value = info

    with pytest.raises(HTTPException):
        _sign(fake_bucket)

    fake_bucket.create_signed_url.assert_not_called()


@pytest.mark.parametrize(
    "data",
    [
        b"<html>" + b"x" * 1018,
        b"\xff\xd8\xff" + b"x" * 1020,
    ],
)
def test_create_signed_url_rejects_content_mismatch(fake_bucket, data):
    fake_bucket.download.return_value = data

    with pytest.raises(HTTPException):
        _sign(fake_bucket)

    fake_bucket.create_signed_url.assert_not_called()


@pytest.mark.parametrize(
    "data,mimetype,extension",
    [
        (b"\x89PNG\r\n\x1a\n" + b"x" * 1016, "image/png", "png"),
        (b"RIFF" + b"x" * 4 + b"WEBP" + b"x" * 1012, "image/webp", "webp"),
    ],
)
def test_create_signed_url_accepts_supported_image_signatures(
    fake_bucket, data, mimetype, extension
):
    path = f"{GROUP}/99999999-9999-4999-8999-999999999999.{extension}"
    fake_bucket.info.return_value = {
        "metadata": {"size": len(data), "mimetype": mimetype},
        "owner": str(ACTOR),
    }
    fake_bucket.download.return_value = data

    assert receipt_storage.create_receipt_signed_url(
        path, GROUP, owner_id=ACTOR
    )


def test_ai_service_accepts_only_internal_signed_url():
    ai_service.assert_internal_signed_url(
        "http://127.0.0.1:54321/storage/v1/object/sign/receipts/group/file.jpg?token=abc"
    )


@pytest.mark.parametrize(
    "url",
    [
        "http://example.com/receipt.jpg",
        "https://evil.example/storage/v1/object/sign/receipts/group/file.jpg?token=abc",
        "http://127.0.0.1:54321/storage/v1/object/public/receipts/file.jpg",
        "http://127.0.0.1:54321/storage/v1/object/sign/receipts/file.jpg",
    ],
)
def test_ai_service_rejects_arbitrary_or_public_url(url):
    with pytest.raises(ValueError, match="internal signed URL"):
        ai_service.assert_internal_signed_url(url)


def test_ai_service_does_not_follow_redirects(monkeypatch):
    captured = {}

    def fake_post(url, **kwargs):
        captured.update(kwargs)
        return SimpleNamespace(
            status_code=302,
            raise_for_status=Mock(),
            json=Mock(return_value={}),
        )

    monkeypatch.setattr(ai_service.requests, "post", fake_post)
    with pytest.raises(ValueError, match="redirected"):
        ai_service.analyze_receipt(
            "http://127.0.0.1:54321/storage/v1/object/sign/receipts/group/file.jpg?token=abc"
        )
    assert captured["allow_redirects"] is False
@pytest.mark.parametrize("value,expected", [("2024-02-29", "2024-02-29"), ("2023-02-29", None), ("2024-02-29T12:00:00Z", None)])
def test_receipt_suggests_only_iso_purchase_dates(value, expected):
    result = ai_service.structured_receipt(f'```json\n{{"items":[{{"item":"Tea","price":2}}],"suggested_occurred_on":"{value}"}}\n```')
    assert result == {"items": [{"item": "Tea", "price": 2}], "suggested_occurred_on": expected}
    assert ai_service.structured_receipt("[]") == {"items": [], "suggested_occurred_on": None}
