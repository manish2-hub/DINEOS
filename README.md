# DineOS: Windows setup (no Docker)

Install: Python 3.12, Node.js 22 LTS, PostgreSQL 16 or 17 (remember the `postgres` password). Redis is not needed yet.

## 1. Database (PowerShell; change 17 to your version)
    & "C:\Program Files\PostgreSQL\17\bin\psql.exe" -U postgres -h 127.0.0.1
Then inside psql:

    CREATE ROLE dineos LOGIN PASSWORD 'dineos_local_pw' CREATEDB;
    CREATE DATABASE dineos OWNER dineos;
    \q

## 2. Configure (project root)
    copy .env.example .env
In `.env` set `POSTGRES_PASSWORD=dineos_local_pw` and a long random `DJANGO_SECRET_KEY`.

## 3. Backend (terminal 1, from project root)
    cd backend
    py -3.12 -m venv .venv
    .\.venv\Scripts\python -m pip install -r requirements.txt
    .\.venv\Scripts\python manage.py makemigrations accounts tenants subscriptions
    .\.venv\Scripts\python manage.py migrate
    .\.venv\Scripts\python manage.py test apps
    .\.venv\Scripts\python -m unittest domain.test_rules
    .\.venv\Scripts\python manage.py seed_demo
    .\.venv\Scripts\python manage.py runserver
Commit the generated migration files.

## 4. Frontend (terminal 2, from project root)
    cd frontend
    npm.cmd install
    npm.cmd run dev
Open http://localhost:5173 and sign in with owner@demo.local / demo12345 (development only).

## Optional: Docker
`docker compose up` (backend and PostgreSQL only; run makemigrations first).
