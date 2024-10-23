# models.py

from beanie import Document
from pydantic import Field, BaseModel
from typing import Optional

class User(Document):
    login: str = Field(unique=True)
    password: str
    is_admin: bool = False

    class Settings:
        name = "users"  # Collection name

class Note(Document):
    title: Optional[str] = None
    text: Optional[str] = None
    author: Optional[str] = None
    date: Optional[str] = None

    class Settings:
        name = "notes"

# Pydantic schemas for request and response bodies
class Token(BaseModel):
    access_token: str
    refresh_token: str
    token_type: str
