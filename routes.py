# routes.py

from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException, Request, status
from fastapi.templating import Jinja2Templates

from dependencies import get_current_user, get_editable_note, get_user_from_token, oauth2_scheme
from models import User, Note, UserCreate, UserLogin, NoteCreate, NoteUpdate, NoteOut, Token
from utils import verify_password, get_password_hash, create_access_token, create_refresh_token, today

router = APIRouter()
templates = Jinja2Templates(directory="templates")


def issue_tokens(user: User) -> Token:
    return Token(
        access_token=create_access_token({"sub": user.login, "is_admin": user.is_admin}),
        refresh_token=create_refresh_token({"sub": user.login}),
    )


# --- Authentication ---

@router.post("/register", status_code=status.HTTP_201_CREATED)
async def register(data: UserCreate):
    if await User.find_one(User.login == data.login):
        raise HTTPException(status_code=409, detail="User already exists")
    await User(login=data.login, password=get_password_hash(data.password)).insert()
    return {"message": "User registered successfully"}


@router.post("/login", response_model=Token)
async def login(data: UserLogin):
    user = await User.find_one(User.login == data.login)
    if not user or not verify_password(data.password, user.password):
        raise HTTPException(status_code=401, detail="Invalid username or password")
    return issue_tokens(user)


@router.post("/token/refresh", response_model=Token)
async def refresh_token(token: str = Depends(oauth2_scheme)):
    user = await get_user_from_token(token, "refresh")
    return issue_tokens(user)


# --- Notes (reading is public, writing needs a token) ---

@router.get("/notes", response_model=list[NoteOut])
async def get_notes():
    notes = await Note.find_all().to_list()
    return [NoteOut.from_note(note) for note in notes]


@router.post("/notes", response_model=NoteOut, status_code=status.HTTP_201_CREATED)
async def add_note(data: NoteCreate, current_user: User = Depends(get_current_user)):
    now = datetime.now(timezone.utc)
    note = Note(title=data.title, text=data.text, author=current_user.login,
                date=now.strftime("%Y-%m-%d"), created_at=now)
    await note.insert()
    return NoteOut.from_note(note)


@router.patch("/notes/{note_id}", response_model=NoteOut)
async def update_note(data: NoteUpdate, note: Note = Depends(get_editable_note)):
    for field, value in data.model_dump(exclude_unset=True).items():
        setattr(note, field, value)
    await note.save()
    return NoteOut.from_note(note)


@router.delete("/notes/{note_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_note(note: Note = Depends(get_editable_note)):
    await note.delete()


@router.get("/users")
async def get_users():
    users = await User.find_all().to_list()
    return [{"username": "Everyone"}] + [{"username": user.login} for user in users]


@router.get("/current_date")
async def get_current_date():
    return {"current_date": today()}


# --- Pages ---

@router.get("/signupPage")
async def signup_page(request: Request):
    return templates.TemplateResponse(request, "signup.html")


@router.get("/loginPage")
async def login_page(request: Request):
    return templates.TemplateResponse(request, "login.html")


@router.get("/")
async def index(request: Request):
    return templates.TemplateResponse(request, "index.html")
