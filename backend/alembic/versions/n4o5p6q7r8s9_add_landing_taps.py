"""Add landing_taps: anonymous daily counter for ad landing pages

Revision ID: n4o5p6q7r8s9
Revises: l2m3n4o5p6q7
Create Date: 2026-12-08

One row per (day, slug, store, event) with a count. Written by POST /go/tap from the
website's /go/<slug> pages. Stores no IP address, user agent or identifier.
"""
from __future__ import annotations

import sqlalchemy as sa
from alembic import op

# revision identifiers, used by Alembic.
revision = "n4o5p6q7r8s9"
down_revision = "l2m3n4o5p6q7"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "landing_taps",
        sa.Column("id", sa.Integer(), primary_key=True, autoincrement=True),
        sa.Column("day", sa.Date(), nullable=False),
        sa.Column("slug", sa.String(length=32), nullable=False),
        sa.Column("store", sa.String(length=16), nullable=False),
        sa.Column("event", sa.String(length=16), nullable=False),
        sa.Column("count", sa.Integer(), nullable=False, server_default="0"),
        sa.UniqueConstraint("day", "slug", "store", "event", name="uq_landing_taps_key"),
    )
    op.create_index("ix_landing_taps_day", "landing_taps", ["day"])


def downgrade() -> None:
    op.drop_index("ix_landing_taps_day", table_name="landing_taps")
    op.drop_table("landing_taps")
