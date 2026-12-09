from datetime import datetime, timedelta, timezone

from conftest import register_and_login
from models import Note, User


async def test_register_ignores_is_admin(client):
    response = await client.post("/register", json={"login": "mallory", "password": "password123", "is_admin": True})
    assert response.status_code == 201
    user = await User.find_one(User.login == "mallory")
    assert user.is_admin is False
    assert user.password != "password123"  # stored as a hash


async def test_register_validates_lengths(client):
    assert (await client.post("/register", json={"login": "ab", "password": "password123"})).status_code == 422
    assert (await client.post("/register", json={"login": "alice", "password": "short"})).status_code == 422


async def test_duplicate_login(client):
    await client.post("/register", json={"login": "alice", "password": "password123"})
    response = await client.post("/register", json={"login": "alice", "password": "password123"})
    assert response.status_code == 409


async def test_wrong_password(client):
    await client.post("/register", json={"login": "alice", "password": "password123"})
    response = await client.post("/login", json={"login": "alice", "password": "wrong-password"})
    assert response.status_code == 401


async def test_add_note_requires_token(client):
    response = await client.post("/notes", json={"title": "Hi", "text": "x"})
    assert response.status_code == 401


async def test_author_and_date_come_from_server(client):
    headers = await register_and_login(client)
    response = await client.post("/notes", json={"title": "Hi", "text": "x", "author": "bob", "date": "1999-01-01"}, headers=headers)
    assert response.status_code == 201
    note = response.json()
    assert note["author"] == "alice"
    assert note["date"] != "1999-01-01"


async def test_only_author_can_edit_and_delete(client):
    alice = await register_and_login(client, "alice")
    bob = await register_and_login(client, "bobby")
    note_id = (await client.post("/notes", json={"title": "Mine"}, headers=alice)).json()["id"]

    assert (await client.patch(f"/notes/{note_id}", json={"text": "hacked"}, headers=bob)).status_code == 403
    assert (await client.delete(f"/notes/{note_id}", headers=bob)).status_code == 403

    response = await client.patch(f"/notes/{note_id}", json={"text": "updated"}, headers=alice)
    assert response.status_code == 200 and response.json()["text"] == "updated"
    assert (await client.delete(f"/notes/{note_id}", headers=alice)).status_code == 204
    assert (await client.get("/notes")).json() == []


async def test_admin_can_delete_any_note(client):
    alice = await register_and_login(client, "alice")
    note_id = (await client.post("/notes", json={"title": "Mine"}, headers=alice)).json()["id"]
    await client.post("/register", json={"login": "admin", "password": "password123"})
    admin = await User.find_one(User.login == "admin")
    admin.is_admin = True
    await admin.save()
    response = await client.post("/login", json={"login": "admin", "password": "password123"})
    headers = {"Authorization": f"Bearer {response.json()['access_token']}"}
    assert (await client.delete(f"/notes/{note_id}", headers=headers)).status_code == 204


async def test_refresh_token_cannot_be_used_as_access(client):
    await client.post("/register", json={"login": "alice", "password": "password123"})
    tokens = (await client.post("/login", json={"login": "alice", "password": "password123"})).json()
    refresh = {"Authorization": f"Bearer {tokens['refresh_token']}"}
    assert (await client.post("/notes", json={"title": "x"}, headers=refresh)).status_code == 401
    new_tokens = await client.post("/token/refresh", headers=refresh)
    assert new_tokens.status_code == 200 and "access_token" in new_tokens.json()


async def test_invalid_note_id(client):
    headers = await register_and_login(client)
    assert (await client.delete("/notes/not-an-id", headers=headers)).status_code == 400


async def test_pages_render(client):
    for path in ("/", "/loginPage", "/signupPage", "/static/js/notes.js"):
        assert (await client.get(path)).status_code == 200


async def test_note_has_creation_time(client):
    headers = await register_and_login(client)
    note = (await client.post("/notes", json={"title": "Hi"}, headers=headers)).json()
    created = datetime.fromisoformat(note["created_at"])
    assert created.tzinfo is not None  # the browser turns it into the reader's local time
    assert abs(datetime.now(timezone.utc) - created) < timedelta(minutes=1)
    assert note["date"] == created.strftime("%Y-%m-%d")

    listed = (await client.get("/notes")).json()[0]  # read back from the database
    assert datetime.fromisoformat(listed["created_at"]).tzinfo is not None


async def test_notes_without_creation_time_still_load(client):
    await Note(title="Old note", author="alice", date="2024-09-10").insert()
    listed = (await client.get("/notes")).json()
    assert listed[0]["created_at"] is None and listed[0]["date"] == "2024-09-10"
