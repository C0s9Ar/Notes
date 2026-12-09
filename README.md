# Notes 📓

[![tests](https://github.com/C0s9Ar/Notes/actions/workflows/tests.yml/badge.svg)](https://github.com/C0s9Ar/Notes/actions/workflows/tests.yml)

A public notes board: anyone can read notes, registered users write their own, and admins can moderate. Built with FastAPI and MongoDB; it ran as a public service on my own Ubuntu VPS.

![Demo: theme switch, sign up, adding and editing notes, filter by author](docs/demo.gif)

## Features

- Sign-up and login with **JWT**: short-lived access token and refresh token, token type checked on every request
- Passwords hashed with **bcrypt**
- Authorization: only the author or an admin can edit or delete a note; author and creation time are set by the server, not the client
- Fully async stack: **FastAPI + Motor + Beanie** (MongoDB ODM)
- Server-side validation with Pydantic schemas, HTML escaping on the frontend
- Frontend on Jinja2 templates and vanilla JS: light and dark theme, works on phones, filtering by author and date
- Tests with pytest on an in-memory MongoDB

## Stack

Python 3.10-3.13, FastAPI, Beanie, Motor, MongoDB, python-jose, passlib/bcrypt, Jinja2, Poetry, Docker, pytest

## Run with Docker

```bash
cp .env.example .env   # set your own SECRET_KEY
docker compose up --build
```

Open http://localhost:5000

On Fedora, Podman works too: `sudo dnf install podman-compose`, then `podman-compose up --build`.

## Run locally

Needs Python 3.10-3.13 and Poetry. If the system Python is newer (Fedora ships 3.14+), install 3.13 next to it (`sudo dnf install python3.13`) and point Poetry at it:

```bash
poetry env use python3.13
poetry install
cp .env.example .env
export $(grep -v '^#' .env | xargs)   # or set the variables any other way
docker run -d --name notes-mongo -p 27017:27017 docker.io/library/mongo:7   # or any MongoDB at MONGO_URL
poetry run uvicorn main:app --reload --port 5000
```

## Tests

```bash
poetry run pytest
```

The tests use an in-memory MongoDB, no server needed.

## API

Interactive docs: `/docs` (Swagger).

| Method | Path | Auth | Description |
| --- | --- | --- | --- |
| POST | `/register` | - | Create a user (`login` 4+ chars, `password` 8+ chars) |
| POST | `/login` | - | Get access and refresh tokens |
| POST | `/token/refresh` | refresh token | Get a new pair of tokens |
| GET | `/notes` | - | All notes |
| POST | `/notes` | access token | Create a note (`title`, `text`) |
| PATCH | `/notes/{id}` | access token, author or admin | Update a note |
| DELETE | `/notes/{id}` | access token, author or admin | Delete a note |
| GET | `/users` | - | Authors for the filter |

## Project structure

```
main.py          app setup, MongoDB connection (lifespan), middleware
routes.py        API and page routes
models.py        Beanie documents and Pydantic schemas
dependencies.py  current user, note permission checks
utils.py         password hashing, JWT helpers
config.py        settings from environment variables
static/, templates/  frontend
tests/           API tests
```

## License

MIT
