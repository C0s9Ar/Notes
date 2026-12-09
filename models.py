# models.py

from datetime import datetime, timezone
from typing import Optional

from beanie import Document, Indexed
from pydantic import BaseModel, Field


# --- Database documents ---

class User(Document):
    login: Indexed(str, unique=True)
    password: str  # bcrypt hash, never the plain password
    is_admin: bool = False

    class Settings:
        name = "users"


class Note(Document):
    title: str
    text: str = ""
    author: str
    date: str  # YYYY-MM-DD in UTC, set by the server (used by the date filter)
    created_at: Optional[datetime] = None  # set by the server; notes from older versions don't have it

    class Settings:
        name = "notes"


# --- Request and response schemas ---

class UserCreate(BaseModel):
    """Sign-up body. is_admin is not accepted from the client."""
    login: str = Field(min_length=4, max_length=32)
    password: str = Field(min_length=8, max_length=128)


class UserLogin(BaseModel):
    login: str
    password: str


class NoteCreate(BaseModel):
    """Author and date are taken from the token and the server clock."""
    title: str = Field(min_length=1, max_length=35)
    text: str = Field(default="", max_length=400)


class NoteUpdate(BaseModel):
    title: Optional[str] = Field(default=None, min_length=1, max_length=35)
    text: Optional[str] = Field(default=None, max_length=400)


class NoteOut(BaseModel):
    id: str
    title: str
    text: str
    author: str
    date: str
    created_at: Optional[str] = None  # ISO 8601 in UTC; the browser shows it in the reader's time zone

    @classmethod
    def from_note(cls, note: Note) -> "NoteOut":
        created_at = note.created_at
        if created_at is not None and created_at.tzinfo is None:
            created_at = created_at.replace(tzinfo=timezone.utc)  # MongoDB gives back naive UTC datetimes
        return cls(id=str(note.id), title=note.title, text=note.text,
                   author=note.author, date=note.date,
                   created_at=created_at.isoformat() if created_at else None)


class Token(BaseModel):
    access_token: str
    refresh_token: str
    token_type: str = "bearer"
