import asyncio
from uuid import uuid4

import pytest
from fastapi import FastAPI
from httpx import ASGITransport, AsyncClient

from app.api.deps import AuthenticatedUser, get_current_user
from app.api.users import router
from app.db.deps import get_db

pytestmark = [pytest.mark.postgres_integration, pytest.mark.asyncio]


def profile_client(factory, actor):
    app = FastAPI()
    app.include_router(router)

    async def current_user():
        return AuthenticatedUser(id=actor, email="averylongusername@example.invalid")

    async def database():
        async with factory() as session, session.begin():
            yield session

    app.dependency_overrides[get_current_user] = current_user
    app.dependency_overrides[get_db] = database
    return AsyncClient(transport=ASGITransport(app=app), base_url="http://integration")


async def test_concurrent_explicit_claim_returns_conflict_not_renamed(pg, session_factory):
    alice, bob = uuid4(), uuid4()
    await pg.executemany("insert into auth.users (id) values ($1)", [(alice,), (bob,)])
    async with profile_client(session_factory, alice) as a, profile_client(session_factory, bob) as b:
        payload = {"username": "abcdefghijklmnopqrstuvwx"}
        claims = await asyncio.gather(a.post("/me/bootstrap", json=payload), b.post("/me/bootstrap", json=payload))
        assert sorted(r.status_code for r in claims) == [200, 409]
        winner_idx = 0 if claims[0].status_code == 200 else 1
        assert claims[winner_idx].json()["username"] == payload["username"]
        loser = (b, a)[winner_idx]
        assert (await loser.put("/me", json=payload)).status_code == 409
        assert (await loser.put("/me", json={"username": "x" * 25})).status_code == 422
        assert await pg.fetchval('select count(*) from public."user"') == 1
        assert (await loser.put("/me", json={"username": "another_username"})).status_code == 200
        assert (await loser.put("/me", json=payload)).status_code == 409
        assert await pg.fetchval('select count(*) from public."user" where username = $1', "another_username") == 1


async def test_bootstrap_retries_generated_collision_and_never_overwrites_edits(pg, session_factory):
    alice, bob = uuid4(), uuid4()
    await pg.executemany("insert into auth.users (id) values ($1)", [(alice,), (bob,)])
    taken = f"averylongus_{alice.hex[:12]}"
    await pg.execute('insert into public."user" (id,username,realname) values ($1,$2,$3)', bob, taken, "Bob")
    async with profile_client(session_factory, alice) as a:
        seeds = await asyncio.gather(a.post("/me/bootstrap", json={}), a.post("/me/bootstrap", json={}))
        assert [r.status_code for r in seeds] == [200, 200]
        assert seeds[0].json() == seeds[1].json()
        username = seeds[0].json()["username"]
        assert username != taken and len(username) == 24
        changed = await a.put("/me", json={"username": "alice_updated", "realname": "Alice", "image_url": "default:bird"})
        repeated = await a.post("/me/bootstrap", json={"username": "ignored", "realname": "Ignore this"})
        assert changed.status_code == 200
        assert repeated.json() == changed.json()
        cleared = await a.put("/me", json={"image_url": None})
        assert cleared.json()["image_url"] is None and cleared.json()["username"] == "alice_updated"
