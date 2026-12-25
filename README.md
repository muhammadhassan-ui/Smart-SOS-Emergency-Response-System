# Mehfooz — Smart SOS & Emergency Response

Mehfooz is a public-safety MVP for sending an emergency alert and optional GPS coordinates to a user's trusted email contacts, while showing the incident in a protected internal operations dashboard.

> **Scope and safety:** Mehfooz is a prototype, not an emergency service. It does not contact police, ambulance, fire, government, or other public emergency services. Alerts require working internet and a running backend. Do not rely on this prototype as your only safety plan.

## What is included

- User registration/login with Argon2 password hashes and expiring JWTs.
- Private trusted-contact management and user-owned incident history.
- SOS categories, browser geolocation when allowed, duplicate-active-alert prevention, and user cancellation.
- PostgreSQL/SQLAlchemy persistence for users, contacts, incidents, notification attempts, and incident-status history.
- Admin role enforced by the API; overview counts, searchable status filters, incident map, and acknowledge/resolve actions.
- SMTP email to trusted contacts. Each attempt is recorded as `SENT`, `FAILED`, or `SKIPPED`; SMTP failures do not remove a persisted incident.
- Gemini automatically classifies an SOS note and adds a short summary; if AI is unavailable, the user can explicitly send SOS with the chosen category instead.
- Responsive React/Vite interface, Leaflet/OpenStreetMap map, and an installable PWA app shell.

## Requirements

- Node.js 20.19+ (or 22.12+) and npm.
- Python 3.10+.
- PostgreSQL 14+ (the local development machine currently has a PostgreSQL 17 Windows service).

## PostgreSQL setup

The PostgreSQL service can be running while the application still cannot connect: configure a database and an account you control before starting the API. In pgAdmin's Query Tool (connected as a PostgreSQL administrator), create a dedicated role and database. Choose a strong, unique password locally:

```sql
CREATE ROLE mehfooz WITH LOGIN PASSWORD 'replace-with-your-own-database-password';
CREATE DATABASE mehfooz OWNER mehfooz;
```

Run these as separate statements (PostgreSQL does not permit `CREATE DATABASE` inside a transaction). If either object already exists, do not drop or reset it. Use the existing database/account or ask its owner to grant the required access. Put the credentials in `backend\.env`, not in source files or the frontend. URL-encode special characters in the database password when placing it in `DATABASE_URL`.

## Configure and run (PowerShell)

From the project root:

```powershell
py -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install -r backend\requirements.txt
if (-not (Test-Path backend\.env)) { Copy-Item backend\.env.example backend\.env }
```

Edit `backend\.env` on your machine:

1. Set `DATABASE_URL` to your PostgreSQL role/password/database.
2. Replace `JWT_SECRET` with a fresh random secret, for example generate one with `python -c "import secrets; print(secrets.token_urlsafe(48))"`. The API refuses to start with a short or unchanged example secret.
3. Set both `BOOTSTRAP_ADMIN_EMAIL` and `BOOTSTRAP_ADMIN_PASSWORD` to create the **first** admin on startup. Use a unique password of at least 10 characters. They are only used to create the account if that email does not exist; later environment changes do not reset an existing account's password. There is intentionally no public admin-registration endpoint.
4. Optionally configure SMTP and Gemini (see below). Keep secrets only in this ignored `.env`.

Start the backend in a PowerShell window:

```powershell
Set-Location backend
python -m uvicorn main:app --reload --env-file .env
```

Start the frontend in a second window from the project root:

```powershell
Set-Location frontend
npm install
if (-not (Test-Path .env)) { Copy-Item .env.example .env }
npm run dev
```

Open the Vite URL (normally `http://localhost:5173`). Set `VITE_API_URL` in `frontend\.env` only if the API is at a different origin; **never** put database, SMTP, or JWT secrets in frontend variables. Both default Vite loopback origins are allowed; replace `FRONTEND_ORIGIN` in `backend\.env` with the exact frontend origin(s) for other hosts (comma-separated for multiple origins).

The API creates missing tables on startup via SQLAlchemy `create_all`; it does not drop tables, erase data, or migrate existing schemas. Review schema changes and back up data before any future migration.

### Local demo without PostgreSQL credentials

To try signup/login before configuring PostgreSQL, run the API in a local-only SQLite demo mode in its own PowerShell window:

```powershell
Set-Location backend
$env:DATABASE_URL = "sqlite:///./mehfooz-demo.db"
$env:JWT_SECRET = (python -c "import secrets; print(secrets.token_urlsafe(48))")
python -m uvicorn main:app --reload
```

Then run the frontend using the command above. This writes data to `backend\mehfooz-demo.db`, does not use PostgreSQL, and sends no email while SMTP is unset. Use synthetic contact details for demos. To return to PostgreSQL, stop this server and start it with the configured `.env` command.

## Optional Gmail notifications

To email trusted contacts, set `SMTP_HOST=smtp.gmail.com`, `SMTP_PORT=587`, `SMTP_USERNAME`, `SMTP_PASSWORD`, and `SMTP_FROM` in `backend\.env`. For Gmail, create a Google App Password for an account with 2-Step Verification; do not use your normal Google password. Never commit `.env` or paste a real secret into frontend code.

With SMTP settings empty or incomplete, notification attempts are stored as `SKIPPED`. With SMTP configured, successful deliveries are recorded as `SENT`; connection/authentication errors are recorded as `FAILED` with a diagnostic message. Delivery can still be rejected downstream or delayed, so these statuses are not a guarantee that a person read an email. Test with your own controlled test inbox and simulated incidents only—never use real emergency details or send test alerts to unsuspecting people.

## Gemini AI suggestions

Paste your Google AI Studio key into the ignored `backend\.env` file, on this line (no quotes):

```env
GEMINI_API_KEY=your_key_here
```

Do not put the key in `backend\.env.example`, frontend code, or chat. Users can press **Get AI suggestion** to preview a category and summary without creating an incident; typing alone does not call Gemini. Pressing **Send SOS** with a note also runs Gemini automatically and uses the returned category and short summary in the incident. In either case the backend sends only the note; account/contact fields and GPS are not sent to Gemini. The interface explains this before submission; avoid putting names or other identifying details in the note. Each request is limited to 500 input characters and 96 output tokens. If no note is provided or Gemini is unavailable during SOS, the user gets a clear prompt and can explicitly send the alert with their selected category without AI. Gemini pricing/quotas depend on the Google project, so check its current quota before use.

## Testing and build

```powershell
Set-Location backend
python -m pytest -q
Set-Location ..\frontend
npm run lint
npm run build
```

The API tests use an isolated in-memory SQLite database and a mocked SMTP transport; they do not contact a mail server or send email. The running application defaults to PostgreSQL. To use the API test suite, keep PostgreSQL available or rely on the isolated test database; tests do not touch the configured PostgreSQL database.

Health check: `GET http://localhost:8000/health` verifies both the API and database connection. Interactive API documentation is at `http://localhost:8000/docs`.

## Important limitations

- GPS is best-effort and requires browser permission; if unavailable, the user can still send an alert without coordinates. Outside `localhost`, browsers generally require HTTPS for geolocation and service-worker installation.
- The PWA caches the application shell, not emergency delivery. Sending an alert requires connectivity to the API.
- Gemini can be previewed without sending an alert using **Get AI suggestion**; it also runs automatically on **Send SOS** when a note is present. Typing alone does not make an API call. The backend forwards only that note—not account identity, contact details, or GPS—to Gemini. Users should remove names and identifying details from the note first. `GEMINI_API_KEY` belongs only in `backend\.env`; without it or when Gemini fails, an explicit fallback lets the user send SOS without AI. Each request is capped at 500 input characters and 96 generated tokens. Gemini's current configured model is `gemini-3.5-flash-lite`; `GEMINI_MODEL` can be changed in `.env`.
- OpenStreetMap provides free map tiles; a network connection is needed to load them. Respect the OpenStreetMap tile usage policy for production traffic.
- Email is the only external notification channel. No SMS, dispatch, responder tracking, push notification, or public emergency-service connection is implemented.
- `create_all` is for the MVP's initial schema only; use reviewed migrations before changing deployed tables.
- Before real-world use, add deployment TLS, backups, audit/retention policies, operational monitoring, accessibility/security review, and jurisdiction-specific privacy/safety review.
