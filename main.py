# main.py

from contextlib import asynccontextmanager

import motor.motor_asyncio
from beanie import init_beanie
from fastapi import FastAPI, Request
from fastapi.staticfiles import StaticFiles

from config import MONGO_URL, MONGO_DB
from models import User, Note
from routes import router as app_router


@asynccontextmanager
async def lifespan(app: FastAPI):
    client = motor.motor_asyncio.AsyncIOMotorClient(MONGO_URL)
    await init_beanie(database=client[MONGO_DB], document_models=[User, Note])
    yield
    client.close()


app = FastAPI(title="Notes", lifespan=lifespan)
app.mount("/static", StaticFiles(directory="static"), name="static")
app.include_router(app_router)


@app.middleware("http")
async def add_no_cache_headers(request: Request, call_next):
    response = await call_next(request)
    response.headers["Cache-Control"] = "no-store, no-cache, must-revalidate, proxy-revalidate"
    response.headers["Pragma"] = "no-cache"
    response.headers["Expires"] = "0"
    return response


if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="0.0.0.0", port=5000)
