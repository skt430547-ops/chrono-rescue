
import os
from dotenv import load_dotenv
from google import genai

load_dotenv()

api_key = os.getenv("GEMINI_API_KEY")

client = genai.Client(api_key=api_key) if api_key else None


def analyze_incident(description: str):

    if client is None:
        return {
            "success": False,
            "message": "Gemini API key is not configured"
        }

    prompt = f"""
    You are an emergency incident triage assistant.

    Analyze this disaster report:

    {description}

    Return:
    1. Incident category
    2. Severity: CRITICAL, HIGH, MEDIUM or LOW
    3. Risk score from 0 to 100
    4. Recommended response
    5. Missing information

    Treat this as a decision-support suggestion.
    Do not invent facts.
    """

    try:
        response = client.models.generate_content(
            model="gemini-2.5-flash",
            contents=prompt
        )

        return {
            "success": True,
            "analysis": response.text
        }

    except Exception as e:
        return {
            "success": False,
            "message": str(e)
        }
