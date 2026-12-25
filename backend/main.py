import os
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy import select, text

from auth import _jwt_secret, hash_password
from database import Base, SessionLocal, engine
from models import User, UserRole
from routes.admin_routes import router as admin_router
from routes.ai_routes import router as ai_router
from routes.auth_routes import router as auth_router
from routes.user_routes import router as user_router


def initialize_database():
    _jwt_secret()
    admin_email = os.getenv("BOOTSTRAP_ADMIN_EMAIL", "").strip().lower()
    admin_password = os.getenv("BOOTSTRAP_ADMIN_PASSWORD", "")
    if bool(admin_email) != bool(admin_password):
        raise RuntimeError("Set both BOOTSTRAP_ADMIN_EMAIL and BOOTSTRAP_ADMIN_PASSWORD, or leave both empty.")
    if admin_password and len(admin_password) < 10:
        raise RuntimeError("BOOTSTRAP_ADMIN_PASSWORD must contain at least 10 characters.")
    Base.metadata.create_all(bind=engine)
    if not admin_email or not admin_password:
        return
    with SessionLocal() as db:
        existing = db.scalar(select(User).where(User.email == admin_email))
        if existing is None:
            db.add(
                User(
                    name="Mehfooz Administrator",
                    email=admin_email,
                    password_hash=hash_password(admin_password),
                    role=UserRole.ADMIN,
                )
            )
            db.commit()


@asynccontextmanager
async def lifespan(_: FastAPI):
    initialize_database()
    yield


app = FastAPI(
    title="Mehfooz API",
    description="Private emergency alerts for a user's trusted contacts and an internal dashboard.",
    version="1.0.0",
    lifespan=lifespan,
)
origins = [
    origin.strip()
    for origin in os.getenv(
        "FRONTEND_ORIGIN",
        "http://localhost:5173,http://127.0.0.1:5173",
    ).split(",")
    if origin.strip()
]
app.add_middleware(
    CORSMiddleware,
    allow_origins=origins,
    allow_credentials=True,
    allow_methods=["GET", "POST", "PATCH", "DELETE", "OPTIONS"],
    allow_headers=["Authorization", "Content-Type"],
)
app.include_router(auth_router, prefix="/api")
app.include_router(ai_router, prefix="/api")
app.include_router(user_router, prefix="/api")
app.include_router(admin_router, prefix="/api")


@app.get("/health")
def health():
    with engine.connect() as connection:
        connection.execute(text("SELECT 1"))
    return {"status": "ok", "database": "connected"}
