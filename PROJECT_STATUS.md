# Status (22 Dec 2026)
Tested: domain rules (order, claim, repeat, stock, escalation, grace, billing, payment retry).
Written, NOT run: Django auth, tenant/outlet scoping, plan checks (no migrations yet).
Not wired: domain rules are not yet called by any API or database model.
Not started: ordering/KDS/billing models and APIs, QR, menu, realtime, Celery, reports, Super Admin UI.
Frontend: minimal login + outlet list only (not yet built or run).
Local dev: Windows without Docker (see README). PostgreSQL required.
Next: verify setup on Windows, then ordering models/APIs with PostgreSQL concurrent-claim tests.
