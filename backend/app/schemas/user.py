from pydantic import BaseModel, Field


class ProfileUpdate(BaseModel):
    """Fields the authenticated user may change on their own profile."""

    username: str | None = Field(
        default=None, min_length=3, max_length=24, pattern=r"^[a-z0-9_]+$"
    )
    realname: str | None = Field(default=None, min_length=1, max_length=80)
    image_url: str | None = None
