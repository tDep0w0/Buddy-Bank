from datetime import datetime
from decimal import Decimal
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, HttpUrl

Role = Literal["owner", "admin", "member"]
InviteStatus = Literal["pending", "accepted", "declined", "cancelled"]


class GroupSettings(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    name: str = Field(min_length=1, max_length=80)
    image_url: HttpUrl | None = None


class GroupCreate(GroupSettings):
    invitee_ids: list[UUID] = Field(default_factory=list, max_length=50)


class GroupId(BaseModel):
    id: UUID


class Target(BaseModel):
    model_config = ConfigDict(extra="forbid")
    user_id: UUID


class RoleChange(BaseModel):
    model_config = ConfigDict(extra="forbid")
    role: Literal["admin", "member"]


class GroupProfile(BaseModel):
    id: UUID
    username: str
    realname: str
    image_url: str | None


class GroupMember(GroupProfile):
    role: Role
    active: bool
    departed_at: datetime | None
    balance: Decimal


class GroupInvitation(BaseModel):
    id: UUID
    group_id: UUID
    group_name: str
    inviter_id: UUID
    inviter_name: str
    invitee_id: UUID
    invitee_name: str
    status: InviteStatus
    created_at: datetime
    resolved_at: datetime | None


class GroupManagement(BaseModel):
    id: UUID
    name: str
    image_url: str | None
    archived_at: datetime | None
    owner_id: UUID | None
    role: Role
    members: list[GroupMember]
    invitations: list[GroupInvitation]
