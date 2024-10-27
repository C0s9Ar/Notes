from typing import Annotated

from bson import ObjectId, errors
from fastapi import Depends, HTTPException, status
from fastapi.security import OAuth2PasswordBearer
from jose import JWTError, jwt

from config import settings
from models import Note, User

oauth2_scheme = OAuth2PasswordBearer(tokenUrl="/login")


async def get_current_user(token: Annotated[str, Depends(oauth2_scheme)]) -> User:
    credentials_exception = HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail="Could not validate credentials",
        headers={"WWW-Authenticate": "Bearer"},
    )
    try:
        payload = jwt.decode(token, settings.SECRET_KEY, algorithms=[settings.ALGORITHM])
        login = payload.get("sub")
        token_type = payload.get("type")
        if login is None or token_type != "access":  # noqa: S105
            raise credentials_exception
    except JWTError as exc:
        raise credentials_exception from exc
    user = await User.find_one(User.login == login)
    if user is None:
        raise credentials_exception
    return user


async def verify_note_permission(
    note_id: str, current_user: Annotated[User, Depends(get_current_user)]
) -> Note:
    try:
        obj_id = ObjectId(note_id)
    except errors.InvalidId as exc:
        raise HTTPException(status_code=400, detail="Invalid note ID") from exc

    note = await Note.get(obj_id)
    if not note:
        raise HTTPException(status_code=404, detail="Note not found")

    if not (current_user.is_admin or current_user.login == note.author):
        raise HTTPException(status_code=403, detail="Not authorized to perform this action")

    return note
