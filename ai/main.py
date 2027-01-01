import hmac
import json
import logging
import os
from typing import Annotated, Any, Literal

from fastapi import Depends, FastAPI, Header, HTTPException
from langchain.agents.structured_output import StructuredOutputError
from langgraph.errors import GraphRecursionError
from openai import OpenAIError
from pydantic import BaseModel, Field

from agent import ChatContext, NoCardsError, recommend
from tools import to_title

logger = logging.getLogger(__name__)

MAX_MESSAGES = 10

AI_SECRET = os.getenv("AI_SECRET")
if not AI_SECRET:
    raise RuntimeError("AI_SECRET is missing: add it to ai/.env")


class Card(BaseModel):
    """ContentItem from src/types/content.ts."""

    id: int
    type: Literal["movie", "series", "cartoon"]
    title: str = Field(max_length=300)
    year: int
    rating: float
    genre: list[str] = []
    poster: str = ""
    description: str = ""
    language: str = ""
    hero: str | None = None
    duration: int | None = None


class Message(BaseModel):
    role: Literal["user", "assistant"]
    content: str = Field(min_length=1, max_length=2000)
    items: list[Card] = []


class ChatRequest(BaseModel):
    messages: list[Message] = Field(min_length=1)
    favorites: list[Card] = []
    language: Literal["Auto", "English", "Russian", "Polish"] = "Auto"


class CardReply(Card):
    reason: str


class ChatReply(BaseModel):
    text: str
    items: list[CardReply]


def check_secret(x_ai_secret: Annotated[str, Header()] = "") -> None:
    if not hmac.compare_digest(x_ai_secret.encode(), AI_SECRET.encode()):
        raise HTTPException(401, "Invalid secret")


def to_history(message: Message) -> dict[str, Any]:
    content = message.content
    if message.role == "assistant":

        picks = [to_title(card.model_dump(exclude_none=True)) for card in message.items]
        content = json.dumps({"text": content, "picks": picks}, ensure_ascii=False)
    return {"role": message.role, "content": content}


app = FastAPI(title="Streamix AI")


@app.get("/health")
def health() -> dict[str, str]:
    return {"status": "ok"}


@app.post(
    "/chat", dependencies=[Depends(check_secret)], response_model_exclude_none=True
)
def chat(request: ChatRequest) -> ChatReply:
    history = request.messages[-MAX_MESSAGES:]
    if history[-1].role != "user":
        raise HTTPException(422, "The last message must be from the user")

    context = ChatContext(
        user_language=request.language,
        favorites=[
            to_title(card.model_dump(exclude_none=True)) for card in request.favorites
        ],
    )
    shown = [
        card.model_dump(exclude_none=True)
        for message in history
        for card in message.items
    ]
    try:
        reply = recommend([to_history(message) for message in history], context, shown)
    except (
        OpenAIError,
        StructuredOutputError,
        GraphRecursionError,
        NoCardsError,
    ) as error:

        logger.error("Chat failed: %s", type(error).__name__)
        raise HTTPException(502, "The assistant is unavailable, try again") from None
    return ChatReply(**reply)
