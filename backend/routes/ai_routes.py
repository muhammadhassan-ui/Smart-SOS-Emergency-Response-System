from fastapi import APIRouter, Depends

from auth import require_user
from models import User
from schemas import AISuggestionInput, AISuggestionOut
from services.gemini import suggest_incident


router = APIRouter(prefix="/ai", tags=["AI assistance"])


@router.post("/suggest", response_model=AISuggestionOut)
def suggest(payload: AISuggestionInput, _: User = Depends(require_user)):
    return suggest_incident(payload.details)
