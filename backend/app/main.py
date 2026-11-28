from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.api import expenses, finance, friends, groups, receipts, settlements, users

app = FastAPI(title="Buddy-Bank API")

# Dev-friendly CORS. Tighten allowed origins before any production deploy.
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(receipts.router, prefix="/api/receipts", tags=["receipts"])
app.include_router(users.router, prefix="/api/users", tags=["users"])
app.include_router(friends.router, prefix="/api/friends")
app.include_router(expenses.router, prefix="/api/expenses", tags=["expenses"])
app.include_router(settlements.router, prefix="/api/groups", tags=["settlements"])
app.include_router(groups.router, prefix="/api/groups")
app.include_router(finance.router, prefix="/api/finance", tags=["finance"])


@app.get("/health", tags=["health"])
async def health() -> dict[str, str]:
    return {"status": "ok"}
