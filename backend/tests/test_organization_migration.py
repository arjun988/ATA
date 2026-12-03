"""Rehearse the additive migration using only the dedicated test database."""
import os
import subprocess

import psycopg
import pytest


def test_existing_accounts_and_content_survive_migration():
    url = os.environ.get("ORG_TEST_DATABASE_URL", "")
    if not url:
        pytest.skip("Requires isolated ORG_TEST_DATABASE_URL")
    assert url.rsplit("/", 1)[-1].startswith("ata_org_test_")
    plain = url.replace("postgresql+asyncpg://", "postgresql://")
    sync = plain.replace("postgresql://", "postgresql+psycopg://")
    def snapshot():
        with psycopg.connect(plain) as conn:
            return {table: conn.execute(f"SELECT count(*) FROM {table}").fetchone()[0]
                for table in ("users", "cases", "case_shares", "conversations", "messages")}
    before = snapshot()
    env = {**os.environ, "DATABASE_URL_SYNC": sync}
    subprocess.run(["alembic", "downgrade", "006"], env=env, check=True, capture_output=True)
    subprocess.run(["alembic", "upgrade", "head"], env=env, check=True, capture_output=True)
    assert snapshot() == before
    with psycopg.connect(plain) as conn:
        invalid = conn.execute("SELECT count(*) FROM users WHERE organization_id IS NULL OR email_verified_at IS NULL OR organization_role != 'member'").fetchone()[0]
        assert invalid == 0
