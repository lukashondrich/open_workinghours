"""
Anonymous tap counter for the website's ad landing pages (/go/<slug>).

The page calls POST /go/tap?slug=ig5&store=ios (navigator.sendBeacon, no body, no cookies)
when a visitor taps a store button. We add one to a per-day counter and store nothing else:
no IP address, no user agent, no identifier. The rate limiter keeps the client IP in memory
for its 60-second window only, as for every other endpoint.
"""
from __future__ import annotations

import re
from datetime import datetime
from typing import Literal
from zoneinfo import ZoneInfo

from fastapi import APIRouter, Depends, HTTPException, Query, Response, status
from sqlalchemy import update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from ..database import get_db
from ..models import LandingTap
from ..rate_limit import rate_limit

router = APIRouter(prefix="/go", tags=["landing"])

_SLUG = re.compile(r"^[a-z0-9][a-z0-9-]{0,31}$")
_BERLIN = ZoneInfo("Europe/Berlin")


def _increment(db: Session, key: dict) -> int:
    return db.execute(
        update(LandingTap).filter_by(**key).values(count=LandingTap.count + 1)
    ).rowcount


@router.post("/tap", status_code=status.HTTP_204_NO_CONTENT)
def count_tap(
    slug: str = Query(..., max_length=32),
    store: Literal["ios", "android"] = Query(...),
    db: Session = Depends(get_db),
    _rl: None = Depends(rate_limit(20, 60)),
) -> Response:
    if not _SLUG.match(slug):
        raise HTTPException(status_code=422, detail="Invalid slug")
    key = {"day": datetime.now(_BERLIN).date(), "slug": slug, "store": store, "event": "tap"}
    if _increment(db, key) == 0:
        try:
            db.add(LandingTap(**key, count=1))
            db.commit()
        except IntegrityError:  # another request created today's row first
            db.rollback()
            _increment(db, key)
            db.commit()
    else:
        db.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)
