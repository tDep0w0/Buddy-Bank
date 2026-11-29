"""One-shot hosted demo smoke. Ordinary users only; requires an empty dev DB."""
import asyncio
import base64
import os
import statistics
import sys
import time
from decimal import Decimal
from datetime import date
from pathlib import Path
from uuid import uuid4

import httpx
from dotenv import dotenv_values

ROOT = Path(__file__).resolve().parents[1]
HOST = 'https://bxzvsnxjjohblxhgnqco.supabase.co'
API = 'http://127.0.0.1:8000/api'
KEY = lambda: str(uuid4())


async def main():
    resume_refund = sys.argv[1:] == ['--resume-refund']
    resume_receipt = resume_refund or sys.argv[1:] == ['--resume-receipt']
    resume = resume_receipt or sys.argv[1:] == ['--resume-after-dispute']
    assert not sys.argv[1:] or resume
    env = dotenv_values(ROOT / 'frontend/.env')
    creds = dotenv_values(ROOT / '.env.e2e.local')
    assert env['EXPO_PUBLIC_SUPABASE_URL'].rstrip('/') == HOST
    public_key = env['EXPO_PUBLIC_SUPABASE_KEY']
    assert not public_key.startswith('sb_secret_')
    headers, ids = {}, {}
    async with httpx.AsyncClient(timeout=25) as h:
        async def call(label, method, url, expected=200, **kwargs):
            r = await h.request(method, url, **kwargs)
            if r.status_code not in ((expected,) if isinstance(expected, int) else expected):
                raise RuntimeError(f'{label}: unexpected HTTP {r.status_code}')
            return r

        for a in 'ABC':
            started = time.perf_counter()
            r = await call('login ' + a, 'POST', HOST + '/auth/v1/token',
                           params={'grant_type': 'password'}, headers={'apikey': public_key},
                           json={k.lower(): creds[f'TEST_USER_{a}_{k}'] for k in ('EMAIL', 'PASSWORD')})
            session = r.json()
            ids[a] = session['user']['id']
            headers[a] = {'apikey': public_key, 'Authorization': 'Bearer ' + session['access_token']}
            print(f'Login {a}: {(time.perf_counter()-started)*1000:.1f} ms', flush=True)
            r = await call('profile', 'GET', HOST + '/rest/v1/user', headers=headers[a],
                           params={'id': 'eq.' + ids[a], 'select': 'username'})
            assert r.json() == [{'username': 'buddy_e2e_' + a.lower()}]

        async def api(a, method, path, expected=200, **kw):
            extra = kw.pop('headers', {})
            label = kw.pop('label', path.split('/')[1])
            r = await call(label, method, API + path, expected, headers={**headers.get(a, {}), **extra}, **kw)
            return r.json() if r.content and 'json' in r.headers.get('content-type', '') else None

        await api(None, 'GET', '/friends/summary', 401)
        for a in 'ABC' if not resume else '':
            r = await api(a, 'GET', '/friends/summary')
            assert Decimal(r['net']) == 0 and not r['groups'], 'Fixture run requires zero starting balances'
            r = await call('empty membership', 'GET', HOST + '/rest/v1/user_group', headers=headers[a])
            assert r.json() == [], 'Fixture run requires empty memberships'
        print('A: sign-in, profile and anonymous rejection verified', flush=True)

        async def request(a, b, action):
            payload = {'receiver_id': ids[b], 'idempotency_key': KEY()}
            first = await api(a, 'POST', '/friends/requests', json=payload)
            assert first == await api(a, 'POST', '/friends/requests', json=payload)
            assert (await api(b, 'GET', '/friends/badge'))['count'] > 0
            await api(a if action == 'cancel' else b, 'POST', f'/friends/requests/{first["id"]}/{action}')

        if not resume:
            await request('A', 'C', 'cancel')
            await request('B', 'C', 'decline')
            await request('A', 'B', 'accept')
            print('B: request, idempotency, badge, cancel, decline and accept verified', flush=True)

        async def group(name, invitees):
            g = (await api('A', 'POST', '/groups/', 201, json={'name': name, 'invitee_ids': [ids[x] for x in invitees]}))['id']
            for a in invitees:
                assert (await call('pre-membership PostgREST', 'GET', HOST + '/rest/v1/group', headers=headers[a], params={'id': 'eq.' + g})).json() == []
                rows = await api(a, 'GET', '/groups/invitations')
                invite = next(x['id'] for x in rows if x['group_id'] == g)
                await api(a, 'POST', f'/groups/{g}/invitations/{invite}/accept', 204)
            return '/groups/' + g

        if resume:
            resume_groups = (await call('resume groups', 'GET', HOST + '/rest/v1/group', headers=headers['A'],
                               params={'select':'id,name'})).json()
            expected_names = {'Demo · Shared trip', 'Demo · Multiple payers'}
            if resume_receipt:
                expected_names.add('Demo · Refund after settlement')
            assert {r['name'] for r in resume_groups} == expected_names and len(resume_groups) == len(expected_names)
            demo = '/groups/' + next(r['id'] for r in resume_groups if r['name'] == 'Demo · Shared trip')
        else:
            demo = await group('Demo · Shared trip', 'BC')
            await api('C', 'PUT', demo + '/settings', 403, json={'name': 'Denied'})
            await api('A', 'PUT', demo + '/members/' + ids['B'] + '/role', 204, json={'role': 'admin'})
            await api('B', 'PUT', demo + '/settings', 204, json={'name': 'Demo · Shared trip'})
            await api('A', 'POST', demo + '/transfer-ownership', 204, json={'user_id': ids['B']})
            await api('B', 'POST', demo + '/transfer-ownership', 204, json={'user_id': ids['A']})
            await api('A', 'POST', demo + '/archive', 204)
            await api('A', 'POST', demo + '/restore', 204)
            print('C: group role, membership, edit, transfer, archive and restore verified', flush=True)

        def shares(**parts):
            return [{'user_id': ids[a], 'amount': str(n)} for a, n in parts.items()]

        async def expense(g, amount, split, **extra):
            t = time.perf_counter()
            result = await api('A', 'POST', '/expenses/', json={'group_id': g.rsplit('/', 1)[-1],
                'payer_id': ids['A'], 'description': 'Synthetic shared expense', 'category': 'general',
                'amount': str(amount), 'splits': split, **extra}, headers={'Idempotency-Key': KEY()})
            print(f'Expense submit sample: {(time.perf_counter()-t)*1000:.1f} ms', flush=True)
            return result

        async def balances(g, *values):
            result = await api('A', 'GET', g + '/management')
            actual = {x['id']: Decimal(x['balance']) for x in result['members']}
            assert actual == {ids[a]: Decimal(v) for a, v in zip('ABC', values)}, 'Unexpected ledger balances'
            assert sum(actual.values()) == 0

        if resume:
            rows = (await api('A', 'GET', '/expenses/search', params={'group_id': demo.rsplit('/',1)[-1]}))['items']
            assert len(rows) == 1 and Decimal(rows[0]['amount']) == 120
            original = rows[0]
        else:
            original = await expense(demo, 120, shares(A=40, B=40, C=40))
            await balances(demo, 80, -40, -40)
            await api('B', 'DELETE', '/expenses/' + original['id'], 403)
            print('D: exact 120 reference balance and expense ownership verified', flush=True)
            multi = await group('Demo · Multiple payers', 'BC')
            await expense(multi, 120, shares(A=40, B=40, C=40), payers=shares(A=80, B=40))
            await balances(multi, 40, 0, -40)
            print('E: multiple payer reference balance verified', flush=True)

        async def report(g, amount):
            return g + '/payment-reports/' + (await api('B', 'POST', g + '/payment-reports',
                json={'lender_id': ids['A'], 'amount': str(amount), 'idempotency_key': KEY()}))['id']

        if resume_receipt:
            await balances(demo, 80, -40, -40)
            assert {'correction_rejected', 'correction_approved'} <= {
                x['event_type'] for x in await api('A', 'GET', demo + '/activity')}
        elif resume:
            rows = await api('A', 'GET', demo + '/payment-reports')
            assert sorted(r['status'] for r in rows) == ['confirmed', 'disputed']
            settled = next(r for r in rows if r['status'] == 'confirmed')
            assert Decimal(settled['amount']) == 15
            pending = demo + '/payment-reports/' + next(r['id'] for r in rows if r['status'] == 'disputed')
        else:
            pay = await report(demo, 15)
            await balances(demo, 80, -40, -40)
            await api('B', 'POST', pay + '/confirm', 403)
            t = time.perf_counter()
            settled = await api('A', 'POST', pay + '/confirm')
            print(f'Payment confirmation sample: {(time.perf_counter()-t)*1000:.1f} ms', flush=True)
            assert settled == await api('A', 'POST', pay + '/confirm')
            pending = await report(demo, 1)
            await api('A', 'POST', pending + '/dispute')
        if not resume_receipt:
            await balances(demo, 65, -25, -40)
            await api('B', 'POST', demo + '/settlements', 410,
                      json={'lender_id': ids['A'], 'amount': '1', 'idempotency_key': KEY()})
            await api('B', 'POST', pending + '/cancel', 409)
            await api('B', 'POST', (await report(demo, 1)) + '/cancel')
            print('G: pending, partial confirmation, replay, dispute, cancel and retired route verified', flush=True)
            correction = demo + '/settlements/' + settled['id'] + '/corrections'
            for action in ('reject', 'approve'):
                cid = (await api('B', 'POST', correction, json={'reason': 'Synthetic correction', 'idempotency_key': KEY()}))['id']
                await api('B', 'POST', f'{correction}/{cid}/{action}', 403)
                await api('A', 'POST', f'{correction}/{cid}/{action}')
            await balances(demo, 80, -40, -40)
            events = await api('A', 'GET', demo + '/activity')
            assert {'correction_rejected', 'correction_approved'} <= {x['event_type'] for x in events}
            print('H: correction rejection, approval and append-only activity verified', flush=True)

        if resume_receipt:
            g = '/groups/' + next(r['id'] for r in resume_groups if r['name'] == 'Demo · Refund after settlement')
            await balances(g, 0, 0)
            receipt = Path(os.environ['BB_E2E_RECEIPT_PATH_FILE']).read_text().strip()
            assert receipt.split('/')[0] == g.rsplit('/', 1)[-1]
        else:
            g = await group('Demo · Refund after settlement', 'B')
            receipt = g.rsplit('/', 1)[-1] + '/' + KEY() + '.png'
        png = base64.b64decode('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jYfcAAAAASUVORK5CYII=')
        storage = HOST + '/storage/v1/object/'
        if not resume_receipt:
            await call('private upload', 'POST', storage + 'receipts/' + receipt, (200, 201),
                       headers={**headers['A'], 'Content-Type': 'image/png'}, content=png)
        params = {'group_id': g.rsplit('/', 1)[-1], 'path': receipt}
        if resume_refund:
            rows = (await api('A', 'GET', '/expenses/search', params={'group_id': params['group_id']}))['items']
            assert len(rows) == 1 and Decimal(rows[0]['amount']) == 100
            ev = await api('A', 'GET', '/expenses/' + rows[0]['id'])
            reports = await api('A', 'GET', g + '/settlements')
            assert len(reports) == 1 and reports[0]['status'] == 'confirmed' and Decimal(reports[0]['amount']) == 50
        else:
            await api('A', 'GET', '/receipts/signed-url', params={**params, 'draft': 'true'})
            ev = await expense(g, 100, shares(A=50, B=50), receipt_image_url=receipt)
        signed = await api('B', 'GET', '/receipts/signed-url', params=params)
        assert signed['expiresIn'] == 300
        assert (await call('signed download', 'GET', signed['signedUrl'])).content == png
        await api('C', 'GET', '/receipts/signed-url', 403, params=params)
        await call('public receipt denial', 'GET', storage + 'public/receipts/' + receipt, (400, 403, 404))
        print('K: real private upload, draft, attachment, member download, TTL and public/outsider denial verified', flush=True)
        if not resume_refund:
            pay = await report(g, 50)
            await api('A', 'POST', pay + '/confirm')
        await balances(g, 0, 0)
        await api('A', 'POST', '/expenses/' + ev['id'] + '/refunds',
                  json={'occurred_on': date.today().isoformat(), 'recipients': shares(A=40)},
                  headers={'If-Match': f'"{ev["revision"]}"', 'Idempotency-Key': KEY()})
        await balances(g, -20, 20)
        assert (await api('A', 'GET', g + '/settlements'))[0]['status'] == 'confirmed'
        print('I: exact refund-after-settlement balances and retained payment verified', flush=True)

        direct = '/friends/' + ids['B'] + '/direct-context'
        one, two = await asyncio.gather(*(api('A', 'POST', direct) for _ in range(2)))
        assert one['id'] == two['id']
        dg = '/groups/' + one['id']
        await expense(dg, 8, shares(A=4, B=4))
        await api('C', 'GET', dg + '/management', 404)
        await api('A', 'DELETE', '/friends/' + ids['B'], 204)
        await api('A', 'GET', '/friends/' + ids['B'] + '/detail', 403)
        assert (await api('A', 'GET', dg + '/management'))['members']
        assert await api('B', 'GET', dg + '/activity')
        print('J: concurrent canonical direct context, outsider denial and retained history verified', flush=True)
        await request('A', 'C', 'accept')
        assert (await call('outsider RLS', 'GET', HOST + '/rest/v1/expense', headers=headers['C'],
                           params={'id': 'eq.' + ev['id']})).json() == []
        await call('legacy RPC denial', 'POST', HOST + '/rest/v1/rpc/create_group', (401,403,404),
                   headers=headers['A'], json={'p_name': 'Denied', 'p_image_url': None, 'p_member_ids': []})
        print('L: hosted PostgREST RLS and legacy RPC denial verified', flush=True)

        paths = ['/friends/summary', '/finance/payment-reports/incoming', '/finance/payment-reports/outgoing',
                 '/finance/activity', '/friends/financial-summary', '/friends/requests/incoming',
                 '/friends/requests/outgoing', '/groups/invitations', '/friends/badge',
                 '/friends/' + ids['C'] + '/detail', '/friends/' + ids['C'] + '/activity',
                 '/friends/status/' + ids['B'], demo + '/management', demo + '/debts',
                 demo + '/settlements', demo + '/payment-reports', demo + '/activity',
                 demo + '/eligible-invitees?q=buddy', '/expenses/' + original['id'],
                 '/expenses/' + original['id'] + '/refunds']
        samples = []
        for _ in range(4):
            for path in paths:
                t = time.perf_counter()
                await api('A', 'GET', path)
                samples.append((time.perf_counter()-t)*1000)
        print(f'Functional read matrix: {len(samples)} successes; pooled p50 {statistics.median(samples):.1f} ms; p95 {statistics.quantiles(samples,n=20,method="inclusive")[-1]:.1f} ms', flush=True)


if __name__ == '__main__':
    try:
        asyncio.run(main())
    except RuntimeError as error:
        raise SystemExit(str(error)) from None
    except Exception as error:
        raise SystemExit(f'Stopped: {type(error).__name__}') from None
