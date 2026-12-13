"""Compare only explicitly named synthetic Studio databases after a restore."""
import argparse
import hashlib
import json
import psycopg
from app.services.drafting_studio import decode

TABLES = ("studio_templates", "studio_template_revisions", "studio_drafts", "studio_draft_revisions")


def snapshot(name):
    if not name.startswith("ata_org_test_") or not name.replace("_", "").isalnum():
        raise ValueError("Only an explicit synthetic test database is allowed")
    result = {}
    with psycopg.connect(dbname=name, user="ata", password="ata", host="postgres") as db:
        result["migration"] = db.execute("SELECT version_num FROM alembic_version").fetchone()[0]
        for table in TABLES:
            rows = db.execute(f"SELECT row_to_json(t)::text FROM {table} t ORDER BY id").fetchall()
            result[table] = {"count": len(rows), "sha256": hashlib.sha256("\n".join(r[0] for r in rows).encode()).hexdigest()}
        for table in ("studio_template_revisions", "studio_draft_revisions"):
            for (payload,) in db.execute(f"SELECT payload FROM {table}"):
                assert isinstance(decode(payload), dict), "Restored revision could not be decrypted"
    return result


if __name__ == "__main__":
    parser = argparse.ArgumentParser(); parser.add_argument("source"); parser.add_argument("destination")
    args = parser.parse_args()
    assert args.source != args.destination
    before, after = snapshot(args.source), snapshot(args.destination)
    assert before == after, "Restored Studio data differs"
    print(json.dumps({"matched": True, "migration": after["migration"], "counts": {k: after[k]["count"] for k in TABLES}, "revision_decryption": "passed"}))
