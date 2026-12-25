# Development guide

Install and run the application with the [README](../README.md) first. For the design, see [ARCHITECTURE.md](ARCHITECTURE.md).

Database, volume, and prompt identifiers still start with `ddrag`. Renaming them would disconnect existing data.

## Frontend

Docker Compose serves the built interface at <http://localhost:8080>. For live reload, with the backend running:

```powershell
cd frontend
npm ci
npm run dev
```

Vite proxies API requests to `http://127.0.0.1:8000`. Keep `VITE_API_BASE_URL` empty. Check a change with `npm run lint` and `npm run build`.

## Backend

After a change in `app/`, rebuild with `docker compose up -d --build --wait`. The API documentation is at <http://localhost:8000/docs>.

To run it outside Docker, install Python 3.13, then:

```powershell
python -m venv .venv
.venv\Scripts\Activate.ps1
pip install -e ".[dev]"
```

In `.env`, set `OLLAMA_BASE_URL=http://127.0.0.1:11434` and point `DATABASE_URL` to `127.0.0.1:55432`, then run:

```powershell
python -m alembic upgrade head
python -m uvicorn app.main:app --reload
```

## Tests

The tests need a dedicated PostgreSQL database whose name contains `test`. They erase its records, so never point `TEST_DATABASE_URL` at the application database.

```powershell
docker compose exec postgres createdb -U ddrag ddrag_test
$env:DATABASE_URL="postgresql+psycopg://ddrag:ddrag_dev_password@127.0.0.1:55432/ddrag_test"
python -m alembic upgrade head
Remove-Item Env:DATABASE_URL
```

Replace `ddrag_dev_password` if you changed `POSTGRES_PASSWORD`. Set `TEST_DATABASE_URL` in `.env` as shown in `.env.example`, then run:

```powershell
pytest
pytest evaluation/tests
```

Some evaluation tests are skipped because they need a corpus that is not distributed.

## Database migrations

After changing a model, generate a migration, review it, then apply it:

```powershell
python -m alembic revision --autogenerate -m "describe the change"
python -m alembic upgrade head
```

## Logs and reset

```powershell
docker compose logs -f backend
```

`docker compose down` keeps the data. `docker compose down -v` permanently deletes accounts, documents, conversations, and tickets.
