"""
StayGrid FastAPI Application Entrypoint.
"""

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from app.auth import router as auth_router
from app.routers.discovery import router as discovery_router
from app.routers.bookings import router as bookings_router
from app.routers.dining import router as dining_router
from app.routers.operations import router as operations_router
from app.routers.analytics import router as analytics_router
from app.routers.partners import router as partners_router
from app.routers.platform import router as platform_router

app = FastAPI(
    title="StayGrid Multi-Branch Hotel & Dining API",
    version="1.0.0",
    description="Raw parameterized PyMySQL + FastAPI + Scikit-Learn backend for StayGrid",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173", "http://127.0.0.1:5173"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(auth_router)
app.include_router(discovery_router)
app.include_router(bookings_router)
app.include_router(dining_router)
app.include_router(operations_router)
app.include_router(analytics_router)
app.include_router(partners_router)
app.include_router(platform_router)


@app.get("/api/health")
def health_check():
    return {"status": "ok", "service": "staygrid-api"}
