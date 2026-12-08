# config.py

import os
import secrets
from datetime import timedelta

# Secrets and connection settings come from the environment (see .env.example).
# Without SECRET_KEY a random one is generated, so tokens stop working after a restart.
SECRET_KEY = os.getenv("SECRET_KEY") or secrets.token_urlsafe(32)
MONGO_URL = os.getenv("MONGO_URL", "mongodb://localhost:27017")
MONGO_DB = os.getenv("MONGO_DB", "notes_db")

ALGORITHM = "HS256"
ACCESS_TOKEN_EXPIRE = timedelta(minutes=int(os.getenv("ACCESS_TOKEN_EXPIRE_MINUTES", "30")))
REFRESH_TOKEN_EXPIRE = timedelta(days=int(os.getenv("REFRESH_TOKEN_EXPIRE_DAYS", "30")))
