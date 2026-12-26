
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

app = FastAPI(
    title="Chrono Rescue API",
    description="Disaster Relief Management System",
    version="1.0.0"
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],  # Development only
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

@app.get("/")
def home():
    return {
        "project": "Chrono Rescue",
        "status": "Backend Running",
        "version": "1.0.0"
    }

@app.get("/health")
def health():
    return {"status": "healthy"}

