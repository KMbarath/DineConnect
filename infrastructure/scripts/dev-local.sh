#!/usr/bin/env bash
# Run everything WITHOUT Docker (needs PostgreSQL 14+ and Python 3.11+, Node 20+).
# Usage: ./infrastructure/scripts/dev-local.sh setup   |   ./infrastructure/scripts/dev-local.sh run
set -euo pipefail
cd "$(dirname "$0")/../.."
set -a; . ./.env; set +a
case "${1:-run}" in
  setup)
    # create the DB role + database from the credentials in .env (run once; needs a postgres superuser)
    psql -U postgres -h "$POSTGRES_HOST" -v ON_ERROR_STOP=1 \
      -c "DO \$\$ BEGIN IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname='$POSTGRES_USER') THEN CREATE ROLE $POSTGRES_USER LOGIN PASSWORD '$POSTGRES_PASSWORD'; END IF; END \$\$;" \
      -c "SELECT 'CREATE DATABASE $POSTGRES_DB OWNER $POSTGRES_USER' WHERE NOT EXISTS (SELECT FROM pg_database WHERE datname='$POSTGRES_DB')\gexec"
    python3 -m venv backend/.venv && backend/.venv/bin/pip install -r backend/requirements.txt
    (cd backend && .venv/bin/alembic upgrade head && .venv/bin/python -m app.seed)
    (cd frontend && npm install)
    ;;
  run)
    (cd backend && .venv/bin/uvicorn app.main:app --reload --port 8000) &
    (cd frontend && npm run dev) &
    wait
    ;;
esac
