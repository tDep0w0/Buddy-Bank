from uuid import uuid4

import pytest
from fastapi import FastAPI
from httpx import ASGITransport, AsyncClient

from app.api.deps import AuthenticatedUser, get_current_user
from app.api.friends import router
from app.db.deps import get_db
from tests.integration.test_postgres_concurrency import A, B, C, GROUP, _setup_post_migration

pytestmark = [pytest.mark.postgres_integration, pytest.mark.asyncio]


async def test_summary_discloses_only_direct_current_debts_in_shared_groups(pg, session_factory):
    await _setup_post_migration(pg)
    second, unshared = uuid4(), uuid4()
    await pg.executemany('insert into public."group" (id,name,ownership_unresolved) values ($1,$2,true)', [(second, "Weekend"), (unshared, "Unrelated")])
    await pg.executemany("insert into user_group (group_id,user_id) values ($1,$2)", [(second, A), (second, B), (unshared, B)])
    await pg.execute("insert into friend (user1_id,user2_id) values ($1,$2)", A, B)
    await pg.execute("""
      insert into debt (group_id, borrower_id, lender_id, amount, is_paid) values
      ($1,$2,$3,10.02,false), ($4,$3,$2,3.01,false), ($1,$2,$3,25.00,true),
      ($1,$2,$5,8.00,false), ($6,$2,$3,9.00,false)
    """, GROUP, A, B, second, C, unshared)

    app = FastAPI()
    app.include_router(router)

    async def current_user():
        return AuthenticatedUser(id=A, email=None)

    async def database():
        async with session_factory() as db:
            yield db

    app.dependency_overrides[get_current_user] = current_user
    app.dependency_overrides[get_db] = database
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://integration") as client:
        response = await client.get("/financial-summary")
    assert response.status_code == 200
    summary, = response.json()
    assert summary["id"] == str(B)
    assert summary["you_owe"] == "10.02" and summary["owed_to_you"] == "3.01"
    assert {g["id"]: (g["you_owe"], g["owed_to_you"]) for g in summary["groups"]} == {
        str(GROUP): ("10.02", "0.00"), str(second): ("0.00", "3.01"),
    }
