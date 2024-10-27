# routes.py

from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, Depends, HTTPException, Request
from fastapi.templating import Jinja2Templates
from jose import JWTError, jwt

from config import settings
from dependencies import get_current_user, oauth2_scheme, verify_note_permission
from models import Note, Token, User
from utils import create_access_token, create_refresh_token, get_password_hash, verify_password

router = APIRouter()
templates = Jinja2Templates(directory="templates")

# --- Authentication Routes ---


@router.post("/register")
async def register(user: User):
    existing_user = await User.find_one(User.login == user.login)
    if existing_user:
        raise HTTPException(status_code=409, detail="User already exists")
    user.password = get_password_hash(user.password)
    await user.insert()
    return {"message": "User registered successfully"}


@router.post("/login", response_model=Token)
async def login(data: User):
    user = await User.find_one(User.login == data.login)
    if not user or not verify_password(data.password, user.password):
        raise HTTPException(status_code=401, detail="Invalid username or password")
    access_token_expires = timedelta(minutes=settings.ACCESS_TOKEN_EXPIRE_MINUTES)
    access_token = create_access_token(
        data={"sub": user.login}, expires_delta=access_token_expires
    )
    refresh_token = create_refresh_token(data={"sub": user.login})
    return {
        "access_token": access_token,
        "refresh_token": refresh_token,
        "token_type": "bearer",
    }


@router.post("/token/refresh", response_model=Token)
async def refresh_token(token: str = Depends(oauth2_scheme)):
    credentials_exception = HTTPException(status_code=401, detail="Could not validate credentials")
    try:
        payload = jwt.decode(token, settings.SECRET_KEY, algorithms=[settings.ALGORITHM])
        login: str = payload.get("sub")
        token_type = payload.get("type")
        if login is None or token_type != "refresh":
            raise credentials_exception
    except JWTError:
        raise credentials_exception
    user = await User.find_one(User.login == login)
    if user is None:
        raise credentials_exception
    access_token = create_access_token(
        data={"sub": user.login, "is_admin": user.is_admin},
        expires_delta=timedelta(minutes=settings.ACCESS_TOKEN_EXPIRE_MINUTES),
    )
    refresh_token = create_refresh_token(data={"sub": user.login})
    return {
        "access_token": access_token,
        "refresh_token": refresh_token,
        "token_type": "bearer",
    }


# --- Note Routes ---


@router.post("/add_note")
async def add_note(note: Note):
    await note.insert()
    return {
        "status": "success",
        "message": "Note saved",
        "note": {
            "id": str(note.id),
            "title": note.title,
            "text": note.text,
            "author": note.author,
            "date": note.date,
        },
    }


@router.get("/get_notes")
async def get_notes():
    notes = await Note.find_all().to_list()
    return [
        {
            "title": note.title,
            "text": note.text,
            "author": note.author,
            "date": note.date,
            "id": str(note.id),
        }
        for note in notes
    ]


@router.post("/delete_note/{note_id}")
async def delete_note(note_id: str, current_user: User = Depends(get_current_user)):
    note = await verify_note_permission(note_id, current_user)
    await note.delete()
    return {"status": "success", "message": "Note deleted"}


@router.post("/update_note/{note_id}")
async def update_note(note_id: str, data: Note, current_user: User = Depends(get_current_user)):
    note = await verify_note_permission(note_id, current_user)
    update_data = data.dict(exclude_unset=True)
    for field, value in update_data.items():
        setattr(note, field, value)
    await note.save()
    return {"status": "success", "message": "Note updated"}


# --- Page Routes ---


@router.get("/signupPage")
async def signup_page(request: Request):
    return templates.TemplateResponse("signup.html", {"request": request})


@router.get("/loginPage")
async def login_page(request: Request):
    return templates.TemplateResponse("login.html", {"request": request})


@router.get("/")
async def index(request: Request):
    return templates.TemplateResponse("index.html", {"request": request})


# --- API Routes ---


@router.get("/get_current_date")
async def get_current_date():
    now = datetime.now(timezone.utc)
    formatted_date = now.strftime("%Y-%m-%d")
    return {"current_date": formatted_date}


@router.get("/get_users")
async def get_users():
    users = await User.find_all().to_list()
    usersList = list()
    usersList.append({"username": "Everyone"})
    for user in users:
        usersList.append({"username": user.login})
    return usersList
