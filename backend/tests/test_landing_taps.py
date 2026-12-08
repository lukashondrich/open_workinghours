from __future__ import annotations

from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app.models import LandingTap


def test_tap_creates_then_increments_one_row(client: TestClient, test_db: Session) -> None:
    for _ in range(3):
        assert client.post("/go/tap?slug=ig5&store=ios").status_code == 204
    assert client.post("/go/tap?slug=ig5&store=android").status_code == 204
    assert client.post("/go/tap?slug=ig6&store=ios").status_code == 204

    rows = {(r.slug, r.store): r.count for r in test_db.query(LandingTap).all()}
    assert rows == {("ig5", "ios"): 3, ("ig5", "android"): 1, ("ig6", "ios"): 1}


def test_tap_stores_only_the_counter_fields(client: TestClient, test_db: Session) -> None:
    client.post("/go/tap?slug=ig5&store=ios", headers={"User-Agent": "X", "X-Real-IP": "203.0.113.9"})
    assert {c.name for c in LandingTap.__table__.columns} == {"id", "day", "slug", "store", "event", "count"}
    row = test_db.query(LandingTap).one()
    assert (row.event, row.count) == ("tap", 1)


def test_tap_rejects_unknown_store_and_bad_slug(client: TestClient, test_db: Session) -> None:
    assert client.post("/go/tap?slug=ig5&store=windows").status_code == 422
    assert client.post("/go/tap?slug=../etc&store=ios").status_code == 422
    assert client.post("/go/tap?store=ios").status_code == 422
    assert test_db.query(LandingTap).count() == 0


def test_tap_is_rate_limited(client: TestClient) -> None:
    codes = [client.post("/go/tap?slug=ig5&store=ios").status_code for _ in range(21)]
    assert codes[:20] == [204] * 20 and codes[20] == 429
