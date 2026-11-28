import re
import uuid
from typing import Any

from app.core.config import supabase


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
        .select("sender_id, receiver_id")
        .or_(f"sender_id.eq.{user_id},receiver_id.eq.{user_id}")
        .execute()
        .data
        or []
    )

    requested_ids = set()
    for r in requests:
        requested_ids.add(r["sender_id"])
        requested_ids.add(r["receiver_id"])
    requested_ids.discard(user_id)

    for user in users:
        uid = user["id"]

        if uid in friend_ids:
            user["status"] = "friend"
        elif uid in requested_ids:
            user["status"] = "requested"
        else:
            user["status"] = "normal"

    return users


def _name_from_email(email: str | None) -> str:
    base = (email or "user").split("@", 1)[0].lower()
    base = re.sub(r"[^a-z0-9_]", "", base)[:20] or "user"
    if len(base) < 3:
        base = (base + "user")[:3]
    return base


async def upsert_profile(
    user_id: uuid.UUID,
    email: str | None,
    payload: dict[str, Any],
) -> dict[str, Any]:
    """Create or update the caller's profile using the service-role client.

    Live RLS on ``public.user`` only grants SELECT, so the client cannot insert
    a missing row itself. The identity still comes from the verified token,
    never from the request body.
    """

    uid = str(user_id)
    existing_rows = (
        supabase.table("user")
        .select("id, username, realname, image_url")
        .eq("id", uid)
        .execute()
        .data
        or []
    )
    existing = existing_rows[0] if existing_rows else {}
    fallback = _name_from_email(email)

    username = payload.get("username", existing.get("username") or fallback)
    if "username" in payload or not existing:
        conflicts = (
            supabase.table("user")
            .select("id")
            .eq("username", username)
            .execute()
            .data
            or []
        )
        if any(str(row["id"]) != uid for row in conflicts):
            username = f"{username}_{uid.replace('-', '')[:8]}"[:24]

    values = {
        "id": uid,
        "username": username,
        "realname": payload.get("realname")
        or existing.get("realname")
        or email
        or fallback,
        "image_url": (
            payload["image_url"] if "image_url" in payload else existing.get("image_url")
        ),
    }

    result = supabase.table("user").upsert(values, on_conflict="id").execute()
    return (result.data or [values])[0]
