# DineOS audit (23 Dec 2026)

## Working (API + tests or build)
- JWT login, tenant/outlet scoping, role checks
- Tables, menu (add/list), QR public menu and order
- Waiter claim/approve/cancel, kitchen status flow, waiter direct order
- Session bill and Cash/UPI/Card recording with idempotency

## Fixed in this pass
- Anyone with the QR link could order straight to the kitchen on a verified table (repeat_to_kds plans)
- A table stayed stuck on an open session after all its orders were cancelled
- Frontend production build

## Backend added
Staff and waiter limit, menu edit, outlet settings, GST (CGST/SGST) invoice, sales CSV, customer status and bill request, 90 s escalation flag, 7-day grace, Super Admin APIs, audit log

Also added: variants/add-ons, discount, split calculator, inventory with stock ledger, floors, kitchen station filter, password change

Also added: order edit before approval, waiter assignment, QR rotation, table and menu edit/remove, add outlet, self-registration, plan management, payment history and refunds

Also added: second-phone tracking, item-wise kitchen status, item/category report, food image upload, logout token blacklist, email password reset

## Backend still missing (needs an outside service or decision)
Channels/Redis realtime and Celery (Redis server), WhatsApp (provider), payment gateway (account), printer (model), GST credit note (CA), deployment, backups, monitoring (server)

## Before launch
Security review, load test, production media storage, SMTP settings
