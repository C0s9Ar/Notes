# dependencies.py

from bson import ObjectId
from bson.errors import InvalidId
from fastapi import Depends, HTTPException, status
from fastapi.security import OAuth2PasswordBearer

from models import User, Note
from utils import decode_token

oauth2_scheme = OAuth2PasswordBearer(tokenUrl="/login")

credentials_exception = HTTPException(
    status_code=status.HTTP_401_UNAUTHORIZED,
    detail="Could not validate credentials",
    headers={"WWW-Authenticate": "Bearer"},
)


async def get_user_from_token(token: str, expected_type: str) -> User:
    login = decode_token(token, expected_type)
    if login is None:
        raise credentials_exception
    user = await User.find_one(User.login == login)
    if user is None:
        raise credentials_exception
    return user


async def get_current_user(token: str = Depends(oauth2_scheme)) -> User:
    return await get_user_from_token(token, "access")


async def get_editable_note(note_id: str, current_user: User = Depends(get_current_user)) -> Note:
    """Returns the note if the current user is its author or an admin."""
    try:
        obj_id = ObjectId(note_id)
    except InvalidId:
        raise HTTPException(status_code=400, detail="Invalid note ID")

    note = await Note.get(obj_id)
    if not note:
        raise HTTPException(status_code=404, detail="Note not found")

    if not (current_user.is_admin or current_user.login == note.author):
        raise HTTPException(status_code=403, detail="Not authorized to perform this action")

    return note
