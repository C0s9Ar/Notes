import os
import sys

import pytest_asyncio
from beanie import init_beanie
from httpx import ASGITransport, AsyncClient
from mongomock_motor import AsyncMongoMockClient

os.environ.setdefault("SECRET_KEY", "test-secret")
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from main import app  # noqa: E402
from models import User, Note  # noqa: E402


@pytest_asyncio.fixture
async def client():
    # In-memory MongoDB instead of a real one
    await init_beanie(database=AsyncMongoMockClient()["test_db"], document_models=[User, Note])
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as c:
        yield c


async def register_and_login(client, login="alice", password="password123"):
    await client.post("/register", json={"login": login, "password": password})
    response = await client.post("/login", json={"login": login, "password": password})
    return {"Authorization": f"Bearer {response.json()['access_token']}"}
