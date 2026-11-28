from typing import Annotated
from uuid import UUID, uuid4

from fastapi import APIRouter, Depends, Query, Response
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import AuthenticatedUser, get_current_user
from app.api.expense_guards import acquire_financial_group_lock
from app.db.deps import get_db
from app.schemas.group import (
    GroupCreate, GroupId, GroupInvitation, GroupManagement, GroupProfile, GroupSettings, RoleChange, Target,
)
from app.schemas.phase10 import DebtEdge
from app.services import group as svc
from app.services.finance import group_debts

router = APIRouter(tags=["groups"])
Actor = Annotated[AuthenticatedUser, Depends(get_current_user)]
Read = Annotated[AsyncSession, Depends(get_db)]
Write = Annotated[AsyncSession, Depends(get_db, scope="function")]


@router.post("/", status_code=201, response_model=GroupId)
async def create_group(body: GroupCreate, actor: Actor, db: Write):
    group_id = uuid4()
    await acquire_financial_group_lock(db, group_id)
    profile = await svc.write(db, 'select id from public."user" where id = :actor for key share', actor=actor.id)
    if profile.scalar_one_or_none() is None:
        raise svc.conflict("Set up your profile before creating a group.")
    await svc.write(db, '''
        insert into public."group" (id, name, image_url, owner_id) values (:g, :name, :image, :actor)
    ''', g=group_id, name=body.name, image=str(body.image_url) if body.image_url else None, actor=actor.id)
    await svc.write(db, 'insert into public.user_group (group_id, user_id) values (:g, :actor)', g=group_id, actor=actor.id)
    group = svc.LockedGroup(group_id, {actor.id}, None)
    if len(set(body.invitee_ids)) != len(body.invitee_ids):
        raise svc.conflict("Remove duplicate invitees before creating the group.")
    for target in sorted(body.invitee_ids):
        await svc.insert_invitation(db, group, actor.id, target)
    return GroupId(id=group_id)


@router.get("/invitations", response_model=list[GroupInvitation])
async def inbox(actor: Actor, db: Read):
    return (await svc.rows(db, svc.INVITATIONS + '''
        where invitee_id = :actor and status = 'pending' order by i.created_at desc, i.id
    ''', actor=actor.id)).all()


@router.get("/{group_id}/debts", response_model=list[DebtEdge])
async def group_outstanding_debts(group_id: UUID, actor: Actor, db: Read):
    return await group_debts(db, actor.id, group_id)


@router.get("/{group_id}/management", response_model=GroupManagement)
async def management(group_id: UUID, actor: Actor, db: Read):
    # Authorization, roles and invitation visibility come from one snapshot.
    await svc.write(db, "set transaction isolation level repeatable read read only")
    role = await svc.member_role(db, group_id, actor.id)
    if role is None:
        raise svc.not_found()
    group = (await svc.rows(db, '''select id, name, image_url, archived_at, owner_id from public."group" where id = :g''', g=group_id)).one()
    members = (await svc.rows(db, svc.GROUP_MEMBERS, group_id=group_id)).all()
    invites = (await svc.rows(db, svc.INVITATIONS + '''
        where i.group_id = :g order by (i.status = 'pending') desc, i.created_at desc, i.id
    ''', g=group_id)).all() if role in svc.MANAGERS else []
    return {**group, "role": role, "members": members, "invitations": invites}


@router.put("/{group_id}/settings", status_code=204)
async def update_settings(group_id: UUID, body: GroupSettings, actor: Actor, db: Write):
    group = await svc.lock_group(db, group_id)
    await svc.must_be(db, group, actor.id, *svc.MANAGERS)
    group.require_open()
    await svc.write(db, 'update public."group" set name = :name, image_url = :image where id = :g',
                    g=group_id, name=body.name, image=str(body.image_url) if body.image_url else None)
    return Response(status_code=204)


@router.get("/{group_id}/eligible-invitees", response_model=list[GroupProfile])
async def eligible_invitees(group_id: UUID, actor: Actor, db: Read, q: Annotated[str, Query(min_length=2, max_length=80)]):
    await svc.write(db, "set transaction isolation level repeatable read read only")
    group = (await svc.rows(db, 'select archived_at from public."group" where id = :g', g=group_id)).one_or_none()
    role = await svc.member_role(db, group_id, actor.id)
    if role is None or group is None:
        raise svc.not_found()
    if role not in svc.MANAGERS or group.archived_at:
        raise svc.forbidden()
    return (await svc.rows(db, '''
        select u.id, u.realname, u.username, u.image_url from public."user" u
        where (position(lower(:q) in lower(u.username)) > 0 or position(lower(:q) in lower(u.realname)) > 0)
          and not exists (select 1 from public.user_group ug where ug.group_id = :g and ug.user_id = u.id and ug.active)
          and not exists (select 1 from public.group_invitation i where i.group_id = :g and i.invitee_id = u.id and i.status = 'pending')
        order by lower(u.realname), u.id limit 20
    ''', g=group_id, q=q.strip())).all() if len(q.strip()) >= 2 else []


@router.post("/{group_id}/invitations", status_code=201, response_model=GroupId)
async def invite(group_id: UUID, body: Target, actor: Actor, db: Write):
    group = await svc.lock_group(db, group_id)
    await svc.must_be(db, group, actor.id, *svc.MANAGERS)
    group.require_open()
    return GroupId(id=await svc.insert_invitation(db, group, actor.id, body.user_id))


@router.post("/{group_id}/invitations/{invite_id}/{action}", status_code=204)
async def resolve_invite(group_id: UUID, invite_id: UUID, action: str, actor: Actor, db: Write):
    if action not in ("accept", "decline", "cancel"):
        raise svc.not_found()
    group = await svc.lock_group(db, group_id)
    invite = (await svc.rows(db, 'select * from public.group_invitation where id = :i and group_id = :g',
                             i=invite_id, g=group_id)).one_or_none()
    if invite is None:
        raise svc.not_found()
    if action == "cancel":
        await svc.must_be(db, group, actor.id, *svc.MANAGERS)
    elif invite.invitee_id != actor.id:
        raise svc.not_found()
    if invite.status != "pending":
        raise svc.conflict("This invitation is no longer pending. Refresh the list.")
    group.require_open()
    if action == "accept":
        if await svc.member_role(db, group_id, invite.inviter_id) not in svc.MANAGERS:
            raise svc.conflict("The inviter no longer has permission to invite members.")
        if actor.id in group.active:
            raise svc.conflict("You are already a member of this group.")
        await svc.write(db, '''
            insert into public.user_group (group_id, user_id) values (:g, :actor)
            on conflict (user_id, group_id) do update set active = true, role = 'member'
        ''', g=group_id, actor=actor.id)
    await svc.write(db, 'update public.group_invitation set status = :status, resolved_at = now() where id = :i',
                    i=invite_id, status={"accept": "accepted", "decline": "declined", "cancel": "cancelled"}[action])
    return Response(status_code=204)


async def depart(group_id: UUID, target: UUID, actor: UUID, db: AsyncSession):
    group = await svc.lock_group(db, group_id)
    if actor not in group.active:
        raise svc.not_found()
    group.require_open()
    target_role = await svc.member_role(db, group_id, target)
    if target_role is None:
        raise svc.not_found()
    if target == actor:
        if target_role == "owner":
            raise svc.conflict("Transfer ownership before leaving the group.")
        if len(group.active) == 1:
            raise svc.conflict("Resolve legacy ownership before the last member leaves.")
    else:
        role = await svc.must_be(db, group, actor, *svc.MANAGERS)
        if target_role == "owner" or (role == "admin" and target_role != "member"):
            raise svc.forbidden()
    await svc.check_settled(db, group_id, target)
    await svc.cancel_invites(db, group_id, target)
    await svc.write(db, "update public.user_group set role = 'member', active = false, departed_at = now() where group_id = :g and user_id = :u", g=group_id, u=target)


@router.post("/{group_id}/leave", status_code=204)
async def leave(group_id: UUID, actor: Actor, db: Write):
    await depart(group_id, actor.id, actor.id, db)
    return Response(status_code=204)


@router.delete("/{group_id}/members/{target_id}", status_code=204)
async def remove_member(group_id: UUID, target_id: UUID, actor: Actor, db: Write):
    if target_id == actor.id:
        raise svc.forbidden("Use Leave Group to leave your own membership.")
    await depart(group_id, target_id, actor.id, db)
    return Response(status_code=204)


@router.put("/{group_id}/members/{target_id}/role", status_code=204)
async def assign_role(group_id: UUID, target_id: UUID, body: RoleChange, actor: Actor, db: Write):
    group = await svc.lock_group(db, group_id)
    await svc.must_be(db, group, actor.id, "owner")
    group.require_open()
    if target_id not in group.active or target_id == actor.id:
        raise svc.conflict("Select an active non-owner member.")
    await svc.write(db, 'update public.user_group set role = :role where group_id = :g and user_id = :u', g=group_id, u=target_id, role=body.role)
    if body.role == "member":
        await svc.cancel_invites(db, group_id, target_id)
    return Response(status_code=204)


@router.post("/{group_id}/transfer-ownership", status_code=204)
async def transfer_owner(group_id: UUID, body: Target, actor: Actor, db: Write):
    group = await svc.lock_group(db, group_id)
    await svc.must_be(db, group, actor.id, "owner")
    group.require_open()
    if body.user_id == actor.id or body.user_id not in group.active:
        raise svc.conflict("Choose another active member as the new owner.")
    await svc.write(db, '''
        update public.user_group set role = case when user_id = :actor then 'admin' else 'member' end
        where group_id = :g and user_id in (:actor, :target)
    ''', g=group_id, actor=actor.id, target=body.user_id)
    await svc.write(db, 'update public."group" set owner_id = :target where id = :g', target=body.user_id, g=group_id)
    return Response(status_code=204)


@router.post("/{group_id}/archive", status_code=204)
async def archive_group(group_id: UUID, actor: Actor, db: Write):
    group = await svc.lock_group(db, group_id)
    await svc.must_be(db, group, actor.id, "owner")
    if group.archived_at is None:
        await svc.check_settled(db, group_id)
        await svc.cancel_invites(db, group_id)
        await svc.write(db, 'update public."group" set archived_at = now() where id = :g', g=group_id)
    return Response(status_code=204)


@router.post("/{group_id}/restore", status_code=204)
async def restore_group(group_id: UUID, actor: Actor, db: Write):
    group = await svc.lock_group(db, group_id)
    await svc.must_be(db, group, actor.id, "owner")
    await svc.write(db, 'update public."group" set archived_at = null where id = :g', g=group_id)
    return Response(status_code=204)
