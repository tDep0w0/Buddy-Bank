from uuid import UUID, uuid4

import pytest

from tests.integration.conftest import make_friend_client
from tests.integration.test_postgres_concurrency import A, B, C, GROUP, _setup_post_migration

pytestmark = [pytest.mark.postgres_integration, pytest.mark.asyncio]


async def _send(client, receiver, key=None):
    return await client.post("/api/friends/requests", json={
        "receiver_id": str(receiver), "idempotency_key": str(key or uuid4()),
    })


async def test_request_lifecycle_badges_status_and_remove(pg, session_factory):
    await _setup_post_migration(pg)
    async with make_friend_client(session_factory, A) as alice, make_friend_client(session_factory, B) as bob:
        key = uuid4()
        sent = await _send(alice, B, key)
        assert sent.status_code == 200, sent.text
        request_id = sent.json()["id"]
        replay = await _send(alice, B, key)
        assert replay.json()["id"] == request_id
        assert (await _send(bob, A)).status_code == 409

        assert (await bob.get("/api/friends/badge")).json()["count"] == 1
        assert len((await bob.get("/api/friends/requests/incoming")).json()) == 1
        assert len((await alice.get("/api/friends/requests/outgoing")).json()) == 1
        assert (await bob.get(f"/api/friends/status/{A}")).json()["status"] == "pending_incoming"
        assert (await alice.get(f"/api/friends/status/{B}")).json()["status"] == "pending_outgoing"

        assert (await alice.post(f"/api/friends/requests/{request_id}/cancel")).status_code == 200
        assert (await bob.get("/api/friends/badge")).json()["count"] == 0
        assert (await bob.post(f"/api/friends/requests/{request_id}/accept")).status_code == 409

        accepted = await _send(alice, B)
        accepted_id = accepted.json()["id"]
        assert (await bob.post(f"/api/friends/requests/{accepted_id}/accept")).status_code == 200
        assert (await alice.get(f"/api/friends/status/{B}")).json()["status"] == "friend"
        assert (await _send(alice, B)).status_code == 409
        assert (await alice.delete(f"/api/friends/{B}")).status_code == 204
        assert (await alice.get(f"/api/friends/status/{B}")).json()["status"] == "not_friend"
        assert (await _send(alice, B)).status_code == 200


async def test_only_recipient_resolves_and_terminal_transitions_conflict(pg, session_factory):
    await _setup_post_migration(pg)
    async with (make_friend_client(session_factory, A) as alice,
                make_friend_client(session_factory, B) as bob,
                make_friend_client(session_factory, C) as carol):
        request_id = (await _send(alice, B)).json()["id"]
        # Outsiders receive the same generic 404 as a missing request.
        assert (await carol.post(f"/api/friends/requests/{request_id}/accept")).status_code == 404
        assert (await carol.post(f"/api/friends/requests/{request_id}/decline")).status_code == 404
        assert (await carol.post(f"/api/friends/requests/{request_id}/cancel")).status_code == 404
        assert (await bob.post(f"/api/friends/requests/{request_id}/decline")).status_code == 200
        assert (await bob.post(f"/api/friends/requests/{request_id}/accept")).status_code == 409


async def test_direct_context_requires_friendship_is_canonical_and_two_person(pg, session_factory):
    await _setup_post_migration(pg)
    async with (make_friend_client(session_factory, A) as alice,
                make_friend_client(session_factory, B) as bob,
                make_friend_client(session_factory, C) as carol):
        assert (await alice.post(f"/api/friends/{C}/direct-context")).status_code == 403
        request_id = (await _send(alice, B)).json()["id"]
        assert (await bob.post(f"/api/friends/requests/{request_id}/accept")).status_code == 200

        first = await alice.post(f"/api/friends/{B}/direct-context")
        assert first.status_code == 200, first.text
        second = await bob.post(f"/api/friends/{A}/direct-context")
        assert second.status_code == 200, second.text
        assert first.json()["id"] == second.json()["id"]
        assert first.json()["created"] is True
        assert second.json()["created"] is False

        detail = await alice.get(f"/api/friends/{B}/detail")
        assert detail.status_code == 200
        assert first.json()["id"] in {g["id"] for g in detail.json()["groups"]}
        for group_id in (GROUP, UUID(first.json()["id"])):
            await pg.execute("""
                insert into public.financial_activity
                  (group_id, event_type, actor_id, subject_type, subject_id, occurred_on, dedupe_key)
                values ($1, 'expense_created', $2, 'expense', gen_random_uuid(), '2026-01-03', gen_random_uuid()::text)
                """, group_id, A)
        activity = await alice.get(f"/api/friends/{B}/activity")
        assert activity.status_code == 200
        assert {r["group_id"] for r in activity.json()} == {str(GROUP), first.json()["id"]}
        assert {r["occurred_on"] for r in activity.json()} == {"2026-01-03"}
        assert len((await alice.get(f"/api/friends/{B}/activity?limit=1")).json()) == 1

        gid = first.json()["id"]
        row = await pg.fetchrow('select direct_pair_low, direct_pair_high from public."group" where id = $1', gid)
        assert str(row["direct_pair_low"]) == str(min(A, B))
        assert str(row["direct_pair_high"]) == str(max(A, B))
        members = await pg.fetch("select user_id from public.user_group where group_id = $1 order by user_id", gid)
        assert [str(m["user_id"]) for m in members] == [str(min(A, B)), str(max(A, B))]
        with pytest.raises(Exception, match="exactly the two paired"):
            await pg.execute(
                "insert into public.user_group (group_id, user_id) values ($1, $2)", gid, C
            )

        # Removing friendship preserves the existing financial context.
        assert (await alice.delete(f"/api/friends/{B}")).status_code == 204
        assert await pg.fetchval('select count(*) from public."group" where id = $1', gid) == 1
        assert (await alice.post(f"/api/friends/{B}/direct-context")).status_code == 403
