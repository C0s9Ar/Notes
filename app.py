from fastapi import FastAPI, Depends, HTTPException, status, Request
from fastapi.responses import JSONResponse
from pydantic import BaseModel, Field
from beanie import Document, init_beanie
import motor.motor_asyncio
from datetime import datetime, timedelta, timezone
from jose import JWTError, jwt
from passlib.context import CryptContext
from typing import Optional, List
from fastapi.security import OAuth2PasswordBearer, OAuth2PasswordRequestForm
from fastapi.templating import Jinja2Templates
from fastapi.staticfiles import StaticFiles
from bson import ObjectId

# Secret key and JWT configuration
SECRET_KEY = "secred-code"  # Enter your secret key
ALGORITHM = "HS256"
ACCESS_TOKEN_EXPIRE_MINUTES = 30
REFRESH_TOKEN_EXPIRE_DAYS = 30

# Password hashing context
pwd_context = CryptContext(schemes=["bcrypt"], deprecated="auto")

# OAuth2 scheme for token extraction
oauth2_scheme = OAuth2PasswordBearer(tokenUrl="token")

# Initialize FastAPI app
app = FastAPI()

# Mount static files and templates
app.mount("/static", StaticFiles(directory="static"), name="static")
templates = Jinja2Templates(directory="templates")

# User model for MongoDB (also used for creating users)
class User(Document):
    login: str = Field(unique=True)
    password: str
    is_admin: bool = False

    class Settings:
        name = "users"  # Collection name

# Note model for MongoDB (also used for creating and updating notes)
class Note(Document):
    title: Optional[str] = None
    text: Optional[str] = None
    author: Optional[str] = None
    date: Optional[str] = None

    class Settings:
        name = "notes"

# Pydantic models for request and response bodies
class Token(BaseModel):
    access_token: str
    refresh_token: str
    token_type: str

# Database connection initialization
@app.on_event("startup")
async def startup():
    client = motor.motor_asyncio.AsyncIOMotorClient("mongodb://localhost:27017")
    await init_beanie(database=client.notes_db, document_models=[User, Note])

# Password verification and hashing functions
def verify_password(plain_password, hashed_password):
    return pwd_context.verify(plain_password, hashed_password)

def get_password_hash(password):
    return pwd_context.hash(password)

# Functions to create access and refresh tokens
def create_access_token(data: dict, expires_delta: Optional[timedelta] = None):
    to_encode = data.copy()
    expire = datetime.now(timezone.utc) + (expires_delta or timedelta(minutes=15))
    to_encode.update({"exp": expire, "type": "access"})
    encoded_jwt = jwt.encode(to_encode, SECRET_KEY, algorithm=ALGORITHM)
    return encoded_jwt

def create_refresh_token(data: dict):
    expire = datetime.now(timezone.utc) + timedelta(days=REFRESH_TOKEN_EXPIRE_DAYS)
    to_encode = data.copy()
    to_encode.update({"exp": expire, "type": "refresh"})
    encoded_jwt = jwt.encode(to_encode, SECRET_KEY, algorithm=ALGORITHM)
    return encoded_jwt

# Dependency to get the current user from the token
async def get_current_user(token: str = Depends(oauth2_scheme)):
    credentials_exception = HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail="Could not validate credentials",
        headers={"WWW-Authenticate": "Bearer"},
    )
    try:
        payload = jwt.decode(token, SECRET_KEY, algorithms=[ALGORITHM])
        login: str = payload.get("sub")
        token_type = payload.get("type")
        if login is None or token_type != "access":
            raise credentials_exception
    except JWTError:
        raise credentials_exception
    user = await User.find_one(User.login == login)
    if user is None:
        raise credentials_exception
    return user

# Route to handle user registration
@app.post("/register")
async def register(user: User):
    existing_user = await User.find_one(User.login == user.login)
    if existing_user:
        raise HTTPException(status_code=409, detail="User already exists")
    user.password = get_password_hash(user.password)
    await user.insert()
    return {"message": "User registered successfully"}

# Route to handle user login
@app.post("/login", response_model=Token)
async def login(data: User):
    user = await User.find_one(User.login == data.login)
    if not user or not verify_password(data.password, user.password):
        raise HTTPException(status_code=401, detail="Invalid username or password")
    access_token_expires = timedelta(minutes=ACCESS_TOKEN_EXPIRE_MINUTES)
    access_token = create_access_token(
        data={"sub": user.login}, expires_delta=access_token_expires
    )
    refresh_token = create_refresh_token(data={"sub": user.login})
    return {
        "access_token": access_token,
        "refresh_token": refresh_token,
        "token_type": "bearer",
    }

# Route to add a new note
@app.post("/add_note")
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
        }
    }

# Route to retrieve all notes
@app.get("/get_notes")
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

# Delete note
@app.post("/delete_note/{note_id}")
async def delete_note(note_id: str, current_user: User = Depends(get_current_user)):
    note = await verify_note_permission(note_id, current_user)
    await note.delete()
    return {"status": "success", "message": "Note deleted"}

# Update note
@app.post("/update_note/{note_id}")
async def update_note(note_id: str, data: Note, current_user: User = Depends(get_current_user)):
    note = await verify_note_permission(note_id, current_user)
    update_data = data.dict(exclude_unset=True)
    for field, value in update_data.items():
        setattr(note, field, value)
    await note.save()
    return {"status": "success", "message": "Note updated"}

async def verify_note_permission(note_id: str, current_user: User = Depends(get_current_user)):
    try:
        obj_id = ObjectId(note_id)
    except Exception:
        raise HTTPException(status_code=400, detail="Invalid note ID")

    note = await Note.get(obj_id)
    if not note:
        raise HTTPException(status_code=404, detail="Note not found")

    if not (current_user.is_admin or current_user.login == note.author):
        raise HTTPException(status_code=403, detail="Not authorized to perform this action")

    return note

# Route to refresh the access token
@app.post("/token/refresh", response_model=Token)
async def refresh_token(token: str = Depends(oauth2_scheme)):
    credentials_exception = HTTPException(
        status_code=401, detail="Could not validate credentials"
    )
    try:
        payload = jwt.decode(token, SECRET_KEY, algorithms=[ALGORITHM])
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
        expires_delta=timedelta(minutes=ACCESS_TOKEN_EXPIRE_MINUTES),
    )
    refresh_token = create_refresh_token(data={"sub": user.login})
    return {
        "access_token": access_token,
        "refresh_token": refresh_token,
        "token_type": "bearer",
    }

# Route to render the signup page
@app.get("/signupPage")
async def signup_page(request: Request):
    return templates.TemplateResponse("signup.html", {"request": request})

# Route to render the login page
@app.get("/loginPage")
async def login_page(request: Request):
    return templates.TemplateResponse("login.html", {"request": request})

# Route to render the index page
@app.get("/")
async def index(request: Request):
    return templates.TemplateResponse("index.html", {"request": request})

# Middleware to add headers to responses
@app.middleware("http")
async def add_headers(request: Request, call_next):
    response = await call_next(request)
    response.headers[
        "Cache-Control"
    ] = "no-store, no-cache, must-revalidate, proxy-revalidate"
    response.headers["Pragma"] = "no-cache"
    response.headers["Expires"] = "0"
    return response

@app.get("/get_current_date")
async def get_current_date():
    now = datetime.now(timezone.utc)
    formatted_date = now.strftime("%Y-%m-%d")
    return {"current_date": formatted_date}

# Run the app
if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="0.0.0.0", port=5000)
