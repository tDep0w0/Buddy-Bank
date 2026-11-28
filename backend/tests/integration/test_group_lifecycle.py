import asyncio
import hashlib
import json
from decimal import Decimal
from uuid import UUID, uuid4

import asyncpg
import pytest
import pytest_asyncio
from fastapi import FastAPI
from httpx import ASGITransport, AsyncClient

from app.api import expenses, groups, settlements
from app.api.deps import AuthenticatedUser, get_current_user
from app.db.deps import get_db
from app.schemas.expense import ExpenseCreate
from tests.integration.conftest import apply_sql_file
from tests.integration.test_postgres_concurrency import A, B, C, EXPENSE, GROUP, _payload, _settlement_payload, _setup_post_migration
from tests.integration.test_storage_hardening import _as_actor

pytestmark = [pytest.mark.postgres_integration, pytest.mark.asyncio]


def client(factory, actor):
    app = FastAPI()
    app.include_router(groups.router, prefix="/groups")
    app.include_router(settlements.router, prefix="/groups")
    app.include_router(expenses.router, prefix="/expenses")

    async def identity():
        return AuthenticatedUser(id=actor, email=None)

    async def database():
        async with factory() as session, session.begin():
            yield session

    app.dependency_overrides.update({get_current_user: identity, get_db: database})
    return AsyncClient(transport=ASGITransport(app=app), base_url="http://integration")


@pytest_asyncio.fixture
async def phase8(pg):
    await _setup_post_migration(pg)
    return pg


async def create(alice, *invitees):
    response = await alice.post("/groups/", json={"name": "Weekend", "invitee_ids": [str(u) for u in invitees]})
    assert response.status_code == 201, response.text
    return f"/groups/{response.json()['id']}"


async def invite(alice, path, actor):
    response = await alice.post(path + "/invitations", json={"user_id": str(actor)})
    assert response.status_code == 201, response.text
    return path + "/invitations/" + response.json()["id"]


async def accept(bob, group):
    invites = (await bob.get("/groups/invitations")).json()
    invite_id = next(i["id"] for i in invites if i["group_id"] == group.split("/")[-1])
    response = await bob.post(f"{group}/invitations/{invite_id}/accept")
    assert response.status_code == 204, response.text


async def settle(alice, bob, group, payload):
    """Borrower reports; recipient confirms. Returns the confirmation."""

    report = await bob.post(group + "/payment-reports", json=payload)
    assert report.status_code == 200, report.text
    return await alice.post(
        group + f"/payment-reports/{report.json()['id']}/confirm"
    )


def payload(group, **kwargs):
    return {**_payload(**kwargs), "group_id": group.split("/")[-1]}


async def test_creation_invite_visibility_and_rls(phase8, session_factory):
    pg = phase8
    async with client(session_factory, A) as a, client(session_factory, B) as b, client(session_factory, C) as c:
        group = await create(a, B)
        gid = UUID(group.split("/")[-1])
        management = (await a.get(group + "/management")).json()
        assert management["owner_id"] == str(A)
        assert [(m["id"], m["role"], m["balance"]) for m in management["members"]] == [(str(A), "owner", "0.00")]
        expense = await a.post("/expenses/", json=payload(group, splits=[{"user_id": str(A), "amount": "10.00"}]))
        assert expense.status_code == 200
        url = f"/expenses/{expense.json()['id']}"
        assert (await c.get("/groups/invitations")).json() == []
        assert (await c.post(f"{group}/invitations/{management['invitations'][0]['id']}/accept")).status_code == 404
        assert (await b.get(group + "/management")).status_code == 404
        assert (await b.get(url)).status_code == 404
        assert (await b.get(group + "/settlements")).status_code == 404
        await _as_actor(pg, "authenticated", B)
        try:
            assert await pg.fetchval('select count(*) from public."group" where id = $1', gid) == 0
            assert await pg.fetchval('select count(*) from public.expense where group_id = $1', gid) == 0
            assert not await pg.fetchval("select has_function_privilege(current_user, 'public.update_group(uuid,uuid,text,text,uuid[])', 'execute')")
            assert not await pg.fetchval("select has_function_privilege(current_user, 'public.create_group(uuid,text,text,uuid[])', 'execute')")
            assert not await pg.fetchval("select has_table_privilege(current_user, 'public.group_invitation', 'select')")
        finally:
            await pg.execute("reset role")
        await accept(b, group)
        assert (await b.get(url)).status_code == 200
        assert (await b.get(group + "/management")).json()["role"] == "member"
        async with pg.transaction():
            await _as_actor(pg, "authenticated", B)
            try:
                await pg.execute("insert into storage.objects (id, bucket_id, name, owner) values ($1, 'receipts', $2,$3)", uuid4(), f"{gid}/{uuid4()}.jpg", str(B))
            finally:
                await pg.execute("reset role")


async def test_admin_permissions_settings_and_no_expense_takeover(phase8, session_factory):
    async with client(session_factory, A) as a, client(session_factory, B) as b, client(session_factory, C) as c:
        group = await create(a, B, C)
        await accept(b, group)
        await accept(c, group)
        ledger = await a.post("/expenses/", json=payload(group))
        assert ledger.status_code == 200
        url = f"/expenses/{ledger.json()['id']}"
        settings = {"name": "Updated trip", "image_url": "https://example.invalid/photo.jpg"}
        assert (await c.put(group + "/settings", json=settings)).status_code == 403
        assert (await c.post(group + "/invitations", json={"user_id": str(uuid4())})).status_code == 403
        assert (await a.put(f"{group}/members/{B}/role", json={"role": "admin"})).status_code == 204
        assert (await b.put(group + "/settings", json=settings)).status_code == 204
        assert (await b.put(f"{group}/members/{C}/role", json={"role": "admin"})).status_code == 403
        assert (await b.delete(f"{group}/members/{A}")).status_code == 403
        assert (await b.post(group + "/archive")).status_code == 403
        assert (await b.delete(url)).status_code == 403
        assert (await c.put(url, json=payload(group))).status_code == 403
        assert (await a.get(url)).json() == ledger.json()
        state = (await b.get(group + "/management")).json()
        assert (state["name"], state["image_url"]) == (settings["name"], settings["image_url"])
        assert sum(Decimal(m["balance"]) for m in state["members"]) == 0


async def test_invitation_races_decline_reinvite_and_revocation(phase8, session_factory):
    async with client(session_factory, A) as a, client(session_factory, B) as b, client(session_factory, C) as c:
        group = await create(a, B)
        await accept(b, group)
        assert (await a.post(group + "/invitations", json={"user_id": str(B)})).status_code == 409
        assert (await a.post(group + "/invitations", json={"user_id": str(uuid4())})).status_code == 422
        responses = await asyncio.gather(*(a.post(group + "/invitations", json={"user_id": str(C)}) for _ in range(2)))
        assert sorted(r.status_code for r in responses) == [201, 409]
        path = group + "/invitations/" + next(r for r in responses if r.status_code == 201).json()["id"]
        assert (await c.post(path + "/decline")).status_code == 204
        assert (await a.put(f"{group}/members/{B}/role", json={"role": "admin"})).status_code == 204
        path = await invite(b, group, C)
        assert (await a.put(f"{group}/members/{B}/role", json={"role": "member"})).status_code == 204
        assert (await c.post(path + "/accept")).status_code == 409
        path = await invite(a, group, C)
        accepted, cancelled = await asyncio.gather(c.post(path + "/accept"), a.post(path + "/cancel"))
        assert sorted([accepted.status_code, cancelled.status_code]) == [204, 409]
        assert ((await c.get(group + "/management")).status_code == 200) == (accepted.status_code == 204)


async def test_departure_preserves_history_and_freezes_settled_expense(phase8, session_factory):
    async with client(session_factory, A) as a, client(session_factory, B) as b:
        group = await create(a, B)
        await accept(b, group)
        assert (await a.post(group + "/leave")).status_code == 409
        ledger = await a.post("/expenses/", json=payload(group))
        assert ledger.status_code == 200
        assert (await b.post(group + "/leave")).status_code == 409
        assert (await a.delete(f"{group}/members/{B}")).status_code == 409
        assert (await settle(a, b, group, _settlement_payload())).status_code == 200
        assert (await b.post(group + "/leave")).status_code == 204
        url = f"/expenses/{ledger.json()['id']}"
        assert (await b.get(url)).status_code == 404
        assert (await a.post("/expenses/", json=payload(group))).status_code == 403
        assert (await a.delete(url)).status_code == 409
        assert (await a.put(url, json=payload(group, splits=[{"user_id": str(A), "amount": "10.00"}]))).status_code == 409
        assert (await a.get(url)).json() == ledger.json()
        history, = (await a.get(group + "/settlements")).json()
        assert history["borrower_id"] == str(B) and history["amount"] == "10.00"
        inactive = next(m for m in (await a.get(group + "/management")).json()["members"] if m["id"] == str(B))
        assert not inactive["active"] and inactive["departed_at"] is not None
        await invite(a, group, B)
        await accept(b, group)
        assert (await b.get(url)).status_code == 200


async def test_transfer_atomic_and_legacy_owner_unresolved(phase8, session_factory):
    pg = phase8
    async with client(session_factory, A) as a, client(session_factory, B) as b, client(session_factory, C) as c:
        legacy = (await a.get(f"/groups/{GROUP}/management")).json()
        assert legacy["owner_id"] is None
        assert all(m["role"] == "member" and m["active"] for m in legacy["members"])
        assert (await a.post(f"/groups/{GROUP}/transfer-ownership", json={"user_id": str(B)})).status_code == 403
        group = await create(a, B, C)
        await accept(b, group)
        await accept(c, group)
        responses = await asyncio.gather(*(a.post(group + "/transfer-ownership", json={"user_id": str(who)}) for who in (B, C)))
        assert sorted(r.status_code for r in responses) == [204, 403]
        state = (await a.get(group + "/management")).json()
        assert state["role"] == "admin"
        assert [m["id"] for m in state["members"] if m["role"] == "owner"] == [state["owner_id"]]
        with pytest.raises(asyncpg.ForeignKeyViolationError):
            async with pg.transaction():
                await pg.execute("update public.user_group set active = false, departed_at = now() where group_id = $1 and user_id = $2", UUID(state["id"]), UUID(state["owner_id"]))


@pytest.mark.parametrize("operation", ["archive", "remove"])
async def test_lifecycle_races_expenses_and_never_hides_obligations(phase8, session_factory, operation):
    async with client(session_factory, A) as a, client(session_factory, B) as b:
        group = await create(a, B, C)
        await accept(b, group)
        creation = a.post("/expenses/", json=payload(group))
        lifecycle = a.post(group + "/archive") if operation == "archive" else a.delete(f"{group}/members/{B}")
        written, changed = await asyncio.gather(creation, lifecycle)
        if written.status_code == 200:
            assert changed.status_code == 409
            assert (await settle(a, b, group, _settlement_payload())).status_code == 200
            retry = await (a.post(group + "/archive") if operation == "archive" else a.delete(f"{group}/members/{B}"))
            assert retry.status_code == 204
        else:
            assert changed.status_code == 204
            assert written.status_code == (409 if operation == "archive" else 403)
        state = (await a.get(group + "/management")).json()
        assert sum(Decimal(m["balance"]) for m in state["members"]) == 0
        if operation == "archive":
            assert state["archived_at"] is not None
            pending = next(i for i in state["invitations"] if i["invitee_id"] == str(C))
            assert pending["status"] == "cancelled"
            async with client(session_factory, C) as c:
                assert (await c.post(f"{group}/invitations/{pending['id']}/accept")).status_code == 409
            assert (await a.post("/expenses/", json=payload(group))).status_code == 409
            assert (await b.post(group + "/payment-reports", json=_settlement_payload())).status_code == 409
            if written.status_code == 200:
                url = f"/expenses/{written.json()['id']}"
                assert (await a.get(url)).status_code == 200
                assert (await a.delete(url)).status_code == 409
            assert (await a.post(group + "/restore")).status_code == 204
            assert (await a.post("/expenses/", json=payload(group))).status_code == 200


async def test_storage_insert_and_replay_follow_archive_and_departure(phase8, session_factory):
    pg = phase8
    async with client(session_factory, A) as a, client(session_factory, B) as b:
        group = await create(a, B)
        await accept(b, group)
        gid = UUID(group.split("/")[-1])
        headers = {"Idempotency-Key": str(uuid4())}
        body = payload(group, payer=B, splits=[{"user_id": str(B), "amount": "10.00"}])
        expense = await b.post("/expenses/", json=body, headers=headers)
        assert expense.status_code == 200, expense.text
        assert (await a.post(group + "/archive")).status_code == 204
        assert (await b.post("/expenses/", json=body, headers=headers)).json() == expense.json()
        await _as_actor(pg, "authenticated", B)
        try:
            assert await pg.fetchval("select count(*) from public.expense where group_id = $1", gid) == 1
            with pytest.raises(asyncpg.InsufficientPrivilegeError):
                await pg.execute("insert into storage.objects (id,bucket_id,name,owner) values ($1,'receipts',$2,$3)", uuid4(), f"{gid}/{uuid4()}.jpg", str(B))
        finally:
            await pg.execute("reset role")
        assert (await a.post(group + "/restore")).status_code == 204
        assert (await b.post(group + "/leave")).status_code == 204
        assert (await b.post("/expenses/", json=body, headers=headers)).status_code == 403
        await _as_actor(pg, "authenticated", B)
        try:
            assert await pg.fetchval('select count(*) from public."group" where id = $1', gid) == 0
            assert await pg.fetchval("select count(*) from public.expense where group_id = $1", gid) == 0
            with pytest.raises(asyncpg.InsufficientPrivilegeError):
                await pg.execute("insert into storage.objects (id,bucket_id,name,owner) values ($1,'receipts',$2,$3)", uuid4(), f"{gid}/{uuid4()}.jpg", str(B))
        finally:
            await pg.execute("reset role")


async def test_upgrade_preserves_predate_replay_revision_and_history(pg, session_factory):
    await _setup_post_migration(pg, through_009=True)
    await pg.execute("insert into public.expense(id, group_id, payer_id, created_by, amount, category, description) values ($1,$2,$3,$3,10,'transport','shared taxi')", EXPENSE, GROUP, A)
    await pg.execute("insert into public.debt(group_id,lender_id,borrower_id,amount,is_paid) values ($1,$2,$3,70,true)", GROUP, A, B)
    snapshot = json.loads(await pg.fetchval("select to_jsonb(e) from public.expense e where id = $1", EXPENSE))
    snapshot.update(amount="10.00", splits=[], items=[])
    # Use the exact pre-010 schema field order for the revision digest.
    ordered = {key: snapshot[key] for key in ("id", "payer_id", "group_id", "created_by", "receipt_image_url", "amount", "description", "category", "created_at", "splits", "items")}
    ordered["created_at"] = ordered["created_at"].replace("+00:00", "Z")
    snapshot["revision"] = hashlib.sha256(json.dumps(ordered, separators=(",", ":")).encode()).hexdigest()
    body = _payload()
    wire = ExpenseCreate.model_validate(body).model_dump(mode="json", exclude={"occurred_on", "allocation_rule", "payers", "merchant", "receipt_summary"})
    digest = hashlib.sha256(json.dumps(wire, sort_keys=True, separators=(",", ":")).encode()).digest()
    key = uuid4()
    await pg.execute("insert into public.expense_create_request(actor_id,request_id,payload_hash,response) values($1,$2,$3,$4::jsonb)", A, key, digest, json.dumps(snapshot))
    await apply_sql_file(pg, "010_expense_occurrence_date.sql")
    await apply_sql_file(pg, "011_group_lifecycle.sql")
    await apply_sql_file(pg, "012_expense_payers_and_rules.sql")
    await apply_sql_file(pg, "013_expense_refunds.sql")
    async with client(session_factory, A) as a:
        headers = {"Idempotency-Key": str(key)}
        for args in (body, {**body, "occurred_on": None}):
            replay = await a.post("/expenses/", headers=headers, json=args)
            assert replay.status_code == 200, replay.text
            assert replay.json()["occurred_on"] is None and replay.json()["id"] == str(EXPENSE)
            assert replay.json()["revision"] == snapshot["revision"]
        read = await a.get(f"/expenses/{EXPENSE}")
        assert read.json()["revision"] == snapshot["revision"]
        assert (await a.post("/expenses/", headers=headers, json={**body, "occurred_on": "2024-01-01"})).status_code == 409
    assert await pg.fetchval("select count(*) from public.expense") == 1
    assert await pg.fetchval("select amount from public.debt where is_paid") == Decimal("70.00")
