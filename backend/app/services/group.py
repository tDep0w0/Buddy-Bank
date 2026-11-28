"""Group lifecycle. Mutations run under the same locks as the expense ledger."""

from dataclasses import dataclass
from datetime import datetime
from uuid import UUID

from fastapi import HTTPException
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.expense_guards import acquire_financial_group_lock, locked_group_member_ids
from app.schemas.group import Role

MANAGERS = ("owner", "admin")

GROUP_MEMBERS = '''
    select u.id, u.username, u.realname, u.image_url, ug.active, ug.departed_at, ug.balance,
           case when g.owner_id = u.id then 'owner' else ug.role end as role
      from public.user_group ug join public."user" u on u.id = ug.user_id
      join public."group" g on g.id = ug.group_id
     where ug.group_id = :group_id
     order by ug.active desc, lower(u.realname), u.id
'''

INVITATIONS = '''
    select i.id, i.group_id, g.name as group_name, i.inviter_id, sender.realname as inviter_name,
           i.invitee_id, recipient.realname as invitee_name, i.status, i.created_at, i.resolved_at
      from public.group_invitation i join public."group" g on g.id = i.group_id
      join public."user" sender on sender.id = i.inviter_id
      join public."user" recipient on recipient.id = i.invitee_id
'''


async def rows(db: AsyncSession, sql: str, **params):
    return (await db.execute(text(sql), params)).mappings()


async def write(db: AsyncSession, sql: str, **params):
    return await db.execute(text(sql), params)


def conflict(detail: str) -> HTTPException:
    return HTTPException(409, detail)


def not_found() -> HTTPException:
    return HTTPException(404, "Group or invitation not found")


def forbidden(detail: str = "Your group role does not allow this action.") -> HTTPException:
    return HTTPException(403, detail)


async def member_role(db: AsyncSession, group_id: UUID, actor: UUID) -> Role | None:
    return (await write(db, '''
        select case when g.owner_id = ug.user_id then 'owner' else ug.role end
          from public.user_group ug join public."group" g on g.id = ug.group_id
         where ug.group_id = :group_id and ug.user_id = :actor and ug.active
    ''', group_id=group_id, actor=actor)).scalar_one_or_none()


@dataclass(frozen=True)
class LockedGroup:
    id: UUID
    active: set[UUID]
    archived_at: datetime | None

    def require_open(self):
        if self.archived_at is not None:
            raise conflict("This group is archived and read-only.")


async def lock_group(db: AsyncSession, group_id: UUID) -> LockedGroup:
    await acquire_financial_group_lock(db, group_id)
    active = await locked_group_member_ids(db, group_id)
    group = (await rows(db, 'select archived_at from public."group" where id = :group_id', group_id=group_id)).one_or_none()
    if group is None:
        raise not_found()
    return LockedGroup(group_id, active, group.archived_at)


async def must_be(db: AsyncSession, group: LockedGroup, actor: UUID, *roles: Role) -> Role:
    if actor not in group.active:
        raise not_found()
    role = await member_role(db, group.id, actor)
    if role not in roles:
        raise forbidden()
    return role


async def insert_invitation(db: AsyncSession, group: LockedGroup, actor: UUID, target: UUID) -> UUID:
    if target == actor or target in group.active:
        raise conflict("This user is already an active member.")
    # Keep the profile key stable until the invitation's FK is checked.
    found = await write(db, 'select id from public."user" where id = :target for key share', target=target)
    if found.scalar_one_or_none() is None:
        raise HTTPException(422, "The invited user does not have an eligible profile.")
    inserted = await write(db, '''
        insert into public.group_invitation (group_id, inviter_id, invitee_id) values (:group_id, :actor, :target)
        on conflict (group_id, invitee_id) where status = 'pending' do nothing returning id
    ''', group_id=group.id, actor=actor, target=target)
    invite_id = inserted.scalar_one_or_none()
    if invite_id is None:
        raise conflict("This user already has a pending invitation.")
    return invite_id


async def check_settled(db: AsyncSession, group_id: UUID, target: UUID | None = None) -> None:
    # Sum alone is insufficient (group balances are always zero-sum). Check
    # every affected balance and any unpaid obligation, even inconsistent data.
    result = await write(db, '''
        select exists(select 1 from public.user_group ug
          where ug.group_id = :g and ug.balance <> 0 and (cast(:target as uuid) is null or ug.user_id = :target))
        or exists(select 1 from public.debt d
          where d.group_id = :g and not d.is_paid and
                (cast(:target as uuid) is null or :target in (d.lender_id, d.borrower_id)))
    ''', g=group_id, target=target)
    if result.scalar_one():
        raise conflict("Settle outstanding obligations before this action.")


async def cancel_invites(db: AsyncSession, group_id: UUID, inviter: UUID | None = None) -> None:
    await write(db, '''
        update public.group_invitation set status = 'cancelled', resolved_at = now()
         where group_id = :g and status = 'pending' and (cast(:inviter as uuid) is null or inviter_id = :inviter)
    ''', g=group_id, inviter=inviter)
