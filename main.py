# main.py

from fastapi import FastAPI, Request
from fastapi.staticfiles import StaticFiles
from beanie import init_beanie
import motor.motor_asyncio
from models import User, Note
from routes import router as app_router
from fastapi.templating import Jinja2Templates

app = FastAPI()

# Mount static files and templates
app.mount("/static", StaticFiles(directory="static"), name="static")
templates = Jinja2Templates(directory="templates")

# Include router
app.include_router(app_router)

# Database connection initialization
@app.on_event("startup")
async def startup():
    client = motor.motor_asyncio.AsyncIOMotorClient("mongodb://localhost:27017")
    await init_beanie(database=client.notes_db, document_models=[User, Note])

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

# Run the app
if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="0.0.0.0", port=5000)
