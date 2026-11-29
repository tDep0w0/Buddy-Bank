import datetime
from uuid import uuid4

import pytest
from pydantic import ValidationError

from app.schemas.phase10 import ActivityRead


def test_activity_serializes_database_date_without_accepting_timestamps():
    day = datetime.date(2026, 1, 3)
    row = dict(id=uuid4(), group_id=uuid4(), event_type="refund_recorded",
               subject_type="expense", subject_id=uuid4(), created_at=datetime.datetime.now(datetime.UTC))
    assert ActivityRead(**row, occurred_on=day).model_dump(mode="json")["occurred_on"] == "2026-01-03"
    with pytest.raises(ValidationError):
        ActivityRead(**row, occurred_on=datetime.datetime.combine(day, datetime.time()))
