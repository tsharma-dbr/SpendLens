"""Claude Sonnet 4.5 via the Emergent LLM key. AI explains numbers; it never computes them."""

import asyncio
import os
import uuid
from typing import AsyncIterator

from emergentintegrations.llm.chat import LlmChat, StreamDone, TextDelta, UserMessage

MODEL = ("anthropic", "claude-sonnet-4-5-20250929")


def _chat(system: str) -> LlmChat:
    return LlmChat(
        api_key=os.environ["EMERGENT_LLM_KEY"],
        session_id=f"spendlens-{uuid.uuid4()}",
        system_message=system,
    ).with_model(*MODEL)


async def stream(system: str, prompt: str) -> AsyncIterator[str]:
    async for ev in _chat(system).stream_message(UserMessage(text=prompt)):
        if isinstance(ev, TextDelta):
            yield ev.content
        elif isinstance(ev, StreamDone):
            break


async def complete(system: str, prompt: str, timeout: float = 90) -> str:
    async def _run() -> str:
        parts = [chunk async for chunk in stream(system, prompt)]
        return "".join(parts).strip()

    return await asyncio.wait_for(_run(), timeout=timeout)
