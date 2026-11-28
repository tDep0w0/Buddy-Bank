import asyncio
from decimal import Decimal
from types import SimpleNamespace
from uuid import UUID

import pytest
from sqlalchemy import Numeric

from app.services.accounting import (
    ExpenseContribution,
    ExpenseValidationError,
    combine_member_expenses,
    validate_expense_request,
)
from app.services.balance import apply_expense
from app.db.models import (
    Debt as DBDebt,
    Expense as DBExpense,
    ExpenseSplit as DBExpenseSplit,
    ReceiptItem as DBReceiptItem,
    UserGroup as DBUserGroup,
)
from app.services.debt import (
    DebtBalanceInvariantError,
    compute_debt_obligations,
    refresh_debt,
)
from app.services.money import (
    MAX_MONEY,
    MonetaryValueError,
    allocate_evenly,
    quantize_money,
    to_money,
)

PAYER = UUID("11111111-1111-4111-8111-111111111111")
BOB = UUID("22222222-2222-4222-8222-222222222222")
CAROL = UUID("33333333-3333-4333-8333-333333333333")
GROUP = UUID("44444444-4444-4444-8444-444444444444")


def _member(user_id, balance=Decimal("0.00"), expense=Decimal("0.00")):
    return SimpleNamespace(user_id=user_id, balance=balance, expense=expense)


def _split(user_id, amount):
    return SimpleNamespace(user_id=user_id, amount=amount)


def _item(price, splits):
    return SimpleNamespace(price=price, splits=splits)


def _request(amount, splits, items=None):
    return SimpleNamespace(
        group_id=GROUP, payer_id=PAYER, amount=amount, splits=splits, items=items
    )


class FakeResult:
    def __init__(self, scalars=None):
        self._scalars = scalars or []

    def scalars(self):
        return SimpleNamespace(all=lambda: self._scalars)

    def scalar_one_or_none(self):
        return None

    def first(self):
        return None


class FakeAccountingSession:
    """Executes real service SQL paths; proves no database constraint itself."""

    def __init__(self, members, debts=None):
        self.members = members
        self.debts = debts or []
        self.updates = []
        self.deleted = []
        self.added = []
        self.flushes = 0

    async def execute(self, stmt, params=None):
        sql = str(stmt)
        if isinstance(params, list):
            self.updates.extend(params)
            return FakeResult()
        bound = dict(params or {})
        if "accounting_group_id" in bound or "debt_group_id" in bound:
            return FakeResult(self.members)
        if "debt_existing_group_id" in bound:
            return FakeResult(self.debts)
        raise AssertionError(f"unexpected statement: {sql}")

    async def delete(self, obj):
        self.deleted.append(obj)

    def add_all(self, objs):
        self.added.extend(objs)

    async def flush(self):
        self.flushes += 1


def test_payer_excluded_from_splits_still_zero_sum():
    contribution = ExpenseContribution.from_request(
        GROUP, PAYER, "100.00", [(BOB, "100.00")]
    )

    deltas = contribution.balance_deltas()

    assert deltas == {PAYER: Decimal("100.00"), BOB: Decimal("-100.00")}
    assert sum(deltas.values(), Decimal("0.00")) == Decimal("0.00")


def test_payer_included_in_splits_credits_only_net_amount():
    contribution = ExpenseContribution.from_request(
        GROUP, PAYER, "100.00", [(PAYER, "40.00"), (BOB, "60.00")]
    )

    deltas = contribution.balance_deltas()

    assert deltas == {PAYER: Decimal("60.00"), BOB: Decimal("-60.00")}


def test_equal_split_remainder_is_deterministic():
    users = [BOB, CAROL, PAYER]

    allocations = allocate_evenly(Decimal("100.00"), users)

    ordered = sorted(users, key=lambda user_id: str(user_id))
    assert [user_id for user_id, _ in allocations] == ordered
    assert [amount for _, amount in allocations] == [
        Decimal("33.34"),
        Decimal("33.33"),
        Decimal("33.33"),
    ]
    assert sum((amount for _, amount in allocations), Decimal("0.00")) == Decimal(
        "100.00"
    )


def test_item_splits_are_validated_against_top_level_only():
    valid = _request(
        "30.00",
        [_split(PAYER, "10.00"), _split(BOB, "20.00")],
        [
            _item("10.00", [_split(PAYER, "10.00")]),
            _item("20.00", [_split(BOB, "20.00")]),
        ],
    )

    assert validate_expense_request(valid).amount == Decimal("30.00")

    double_counted = _request(
        "30.00",
        [_split(PAYER, "10.00"), _split(BOB, "20.00")],
        [
            _item("30.00", [_split(PAYER, "10.00"), _split(BOB, "20.00")]),
            _item("30.00", [_split(PAYER, "10.00"), _split(BOB, "20.00")]),
        ],
    )
    with pytest.raises(ExpenseValidationError, match="item prices"):
        validate_expense_request(double_counted)

    mismatched = _request(
        "30.00",
        [_split(PAYER, "10.00"), _split(BOB, "20.00")],
        [
            _item("10.00", [_split(BOB, "10.00")]),
            _item("20.00", [_split(PAYER, "20.00")]),
        ],
    )
    with pytest.raises(ExpenseValidationError, match="aggregate exactly"):
        validate_expense_request(mismatched)


def test_reversal_then_new_contribution_combines_without_residual():
    old = ExpenseContribution.from_request(GROUP, PAYER, "100.00", [(BOB, "100.00")])
    new = ExpenseContribution.from_request(GROUP, PAYER, "100.00", [(CAROL, "100.00")])

    combined = combine_member_expenses(old.member_expenses(-1), new.member_expenses(1))
    balances = {item.id: item.balance for item in combined}

    assert balances[BOB] == Decimal("100.00")
    assert balances[CAROL] == Decimal("-100.00")
    assert balances[PAYER] == Decimal("0.00")
    assert sum(balances.values(), Decimal("0.00")) == Decimal("0.00")

    expenses = {item.id: item.expense for item in combined}
    assert expenses[BOB] == Decimal("-100.00")
    assert expenses[CAROL] == Decimal("100.00")


def test_apply_expense_uses_real_service_logic_for_signed_deltas():
    async def run():
        members = [_member(PAYER), _member(BOB), _member(CAROL)]
        session = FakeAccountingSession(members)
        contribution = ExpenseContribution.from_request(
            GROUP, PAYER, "100.00", [(BOB, "100.00")]
        )

        await apply_expense(GROUP, contribution.member_expenses(1), session)

        updates = {item["b_user_id"]: item for item in session.updates}
        assert set(updates) == {PAYER, BOB}
        assert updates[PAYER]["b_balance"] == Decimal("100.00")
        assert updates[BOB]["b_balance"] == Decimal("-100.00")
        assert updates[BOB]["b_expense"] == Decimal("100.00")
        assert updates[PAYER]["b_expense"] == Decimal("0.00")

    asyncio.run(run())


def test_apply_expense_rejects_non_member_delta_before_writing():
    async def run():
        session = FakeAccountingSession([_member(PAYER), _member(BOB)])
        bad_delta = SimpleNamespace(
            id=CAROL, balance=Decimal("1.00"), expense=Decimal("1.00")
        )

        with pytest.raises(ExpenseValidationError, match="non-members"):
            await apply_expense(GROUP, [bad_delta], session)

        assert session.updates == []

    asyncio.run(run())


def test_debt_obligations_keep_debtor_and_creditor_directions():
    members = [
        _member(PAYER, Decimal("50.00")),
        _member(BOB, Decimal("-30.00")),
        _member(CAROL, Decimal("-20.00")),
    ]

    obligations = compute_debt_obligations(members)

    assert [(item.borrower_id, item.lender_id, item.amount) for item in obligations] == [
        (BOB, PAYER, Decimal("30.00")),
        (CAROL, PAYER, Decimal("20.00")),
    ]


def test_paid_debt_history_does_not_block_rebuilt_current_obligation():
    async def run():
        members = [_member(PAYER, Decimal("50.00")), _member(BOB, Decimal("-50.00"))]
        paid = SimpleNamespace(borrower_id=BOB, lender_id=PAYER, is_paid=True)
        session = FakeAccountingSession(members, [paid])

        await refresh_debt(GROUP, session)

        assert session.deleted == []
        assert len(session.added) == 1
        assert session.added[0].is_paid is False
        assert session.added[0].borrower_id == BOB
        assert session.flushes == 1

    asyncio.run(run())


def test_refresh_debt_preserves_paid_rows_and_rebuilds_unpaid():
    async def run():
        members = [_member(PAYER, Decimal("50.00")), _member(BOB, Decimal("-50.00"))]
        paid = SimpleNamespace(borrower_id=PAYER, lender_id=BOB, is_paid=True)
        unpaid = SimpleNamespace(borrower_id=BOB, lender_id=PAYER, is_paid=False)
        session = FakeAccountingSession(members, [paid, unpaid])

        await refresh_debt(GROUP, session)

        assert session.deleted == [unpaid]
        assert paid not in session.deleted
        assert session.added[0].borrower_id == BOB
        assert session.added[0].lender_id == PAYER
        assert session.added[0].amount == Decimal("50.00")

    asyncio.run(run())


@pytest.mark.parametrize(
    "value", ["NaN", "Infinity", "-Infinity", "-1.00", "0.001", "10000000000.00"]
)
def test_money_validation_rejects_unsupported_values(value):
    with pytest.raises(MonetaryValueError):
        to_money(value)


def test_context_precision_overflow_is_a_validation_error():
    with pytest.raises(MonetaryValueError, match="supported range"):
        to_money(Decimal("1e26"))

    with pytest.raises(MonetaryValueError, match="supported range"):
        quantize_money(Decimal("1e26"))

    assert to_money(MAX_MONEY) == MAX_MONEY
    with pytest.raises(MonetaryValueError, match="supported range"):
        to_money("9999999999.995")


def test_allocate_evenly_rejects_duplicate_participants():
    with pytest.raises(MonetaryValueError, match="only once"):
        allocate_evenly(Decimal("10.00"), [PAYER, PAYER])


def test_apply_expense_cumulative_overflow_is_a_validation_error():
    async def run():
        member = _member(PAYER, MAX_MONEY)
        session = FakeAccountingSession([member])
        delta = SimpleNamespace(
            id=PAYER, balance=Decimal("0.01"), expense=Decimal("0.00")
        )

        with pytest.raises(ExpenseValidationError, match="cumulative update"):
            await apply_expense(GROUP, [delta], session)

        assert session.updates == []

    asyncio.run(run())


def test_debt_rebuild_requires_exact_zero_group_balance():
    with pytest.raises(DebtBalanceInvariantError, match="sum to zero"):
        compute_debt_obligations(
            [_member(PAYER, Decimal("1.00")), _member(BOB, Decimal("0.00"))]
        )


def test_debt_rebuild_compares_exact_zero_not_epsilon():
    members = [
        _member(PAYER, Decimal("0.01")),
        _member(BOB, Decimal("-0.01")),
        _member(CAROL, Decimal("0.00")),
    ]

    obligations = compute_debt_obligations(members)

    assert [
        (item.borrower_id, item.lender_id, item.amount) for item in obligations
    ] == [(BOB, PAYER, Decimal("0.01"))]
    assert all(item.amount != Decimal("0.00") for item in obligations)


@pytest.mark.parametrize(
    "model, column",
    [
        (DBDebt, "amount"),
        (DBExpense, "amount"),
        (DBReceiptItem, "price"),
        (DBExpenseSplit, "amount"),
        (DBUserGroup, "balance"),
        (DBUserGroup, "expense"),
    ],
)
def test_monetary_orm_columns_are_numeric_decimal(model, column):
    orm_type = model.__table__.c[column].type

    assert isinstance(orm_type, Numeric)
    assert (orm_type.precision, orm_type.scale) == (12, 2)
    assert orm_type.asdecimal is True


@pytest.mark.parametrize(
    "model, constraint_name",
    [
        (DBDebt, "debts_borrower_id_fkey"),
        (DBDebt, "debts_lender_id_fkey"),
        (DBExpense, "expenses_payer_id_fkey"),
        (DBExpenseSplit, "expense_splits_user_id_fkey"),
        (DBUserGroup, "user_group_user_id_fkey"),
    ],
)
def test_financial_foreign_keys_restrict_profile_deletion(model, constraint_name):
    constraint = next(
        fk
        for fk in model.__table__.foreign_key_constraints
        if fk.name == constraint_name
    )

    assert constraint.ondelete == "RESTRICT"


def test_creator_foreign_key_keeps_legacy_set_null_policy():
    from app.db.models import User as DBUser

    profile_fk = next(
        fk
        for fk in DBUser.__table__.foreign_key_constraints
        if fk.name == "users_id_fkey"
    )
    creator_fk = next(
        fk
        for fk in DBExpense.__table__.foreign_key_constraints
        if fk.name == "expenses_created_by_fkey"
    )

    assert profile_fk.ondelete == "CASCADE"
    assert creator_fk.ondelete == "SET NULL"
