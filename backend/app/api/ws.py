from __future__ import annotations

import json
from uuid import UUID

from fastapi import APIRouter, WebSocket, WebSocketDisconnect
from sqlalchemy import select
from sqlalchemy.orm import selectinload

from app.core.security import safe_decode
from app.database.session import AsyncSessionLocal
from app.models.conversation import Conversation, Message, MessageRole
from app.models.user import User
from app.services.agent_runner import run_assistant_turn

router = APIRouter(tags=["websocket"])


@router.websocket("/ws/conversations/{conversation_id}")
async def conversation_ws(websocket: WebSocket, conversation_id: UUID) -> None:
    await websocket.accept()
    token = websocket.query_params.get("token")
    payload = safe_decode(token or "")
    if not payload or payload.get("type") != "access":
        await websocket.send_json({"event": "error", "detail": "Unauthorized"})
        await websocket.close(code=4401)
        return

    try:
        user_id = UUID(payload["sub"])
    except (KeyError, ValueError, TypeError):
        await websocket.close(code=4401)
        return
    try:
        while True:
            raw = await websocket.receive_text()
            data = json.loads(raw)
            content = (data.get("content") or "").strip()
            if not content:
                await websocket.send_json({"event": "error", "detail": "Empty message"})
                continue

            async with AsyncSessionLocal() as db:
                user = (
                    await db.execute(select(User).where(User.id == user_id, User.deleted_at.is_(None)))
                ).scalar_one_or_none()
                if not user or not user.is_active or not user.email_verified_at or not safe_decode(token or ""):
                    await websocket.send_json({"event": "error", "detail": "User not found"})
                    break

                conv = (
                    await db.execute(
                        select(Conversation)
                        .options(selectinload(Conversation.messages))
                        .where(
                            Conversation.id == conversation_id,
                            Conversation.user_id == user.id,
                            Conversation.deleted_at.is_(None),
                        )
                    )
                ).scalar_one_or_none()
                if not conv:
                    await websocket.send_json({"event": "error", "detail": "Conversation not found"})
                    break

                user_msg = Message(
                    conversation_id=conv.id,
                    role=MessageRole.user,
                    content=content,
                    language=data.get("language") or conv.language,
                )
                db.add(user_msg)
                await db.flush()
                await websocket.send_json(
                    {"event": "user_message", "id": str(user_msg.id), "content": user_msg.content}
                )
                await websocket.send_json({"event": "assistant_start"})

                assistant = await run_assistant_turn(db, conv, user_msg, user)
                # Stream content in chunks
                text = assistant.content
                step = max(24, len(text) // 16)
                for i in range(0, len(text), step):
                    await websocket.send_json({"event": "token", "content": text[i : i + step]})
                db.add(assistant)
                await db.commit()
                await websocket.send_json(
                    {
                        "event": "assistant_done",
                        "id": str(assistant.id),
                        "content": assistant.content,
                        "structured": assistant.structured,
                        "citations": assistant.citations,
                    }
                )
    except WebSocketDisconnect:
        return
    except Exception as e:
        try:
            await websocket.send_json({"event": "error", "detail": str(e)})
        except Exception:
            pass
