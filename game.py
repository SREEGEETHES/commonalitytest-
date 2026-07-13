"""
Socket.io event handlers — all real-time game logic.
"""
import asyncio
import random
import time
import uuid
import socketio

import db
from models import Room, Player, Question, DEFAULT_BINARY, DEFAULT_TYPING

_VALID_AVATARS = frozenset(["🦊", "🐱", "🐨", "🐼", "🦄", "🦖", "🦁", "🦉", "👽", "👾"])
_LOBBY_TIMEOUT = 1800   # 30 min
_INPUT_TIMEOUT = 3600   # 60 min
_RATE_LIMIT: dict = {}  # ip -> [list of timestamps]
_RATE_MAX = 10
_RATE_WINDOW = 60


def _check_rate_limit(ip: str) -> bool:
    now = time.time()
    timestamps = _RATE_LIMIT.get(ip, [])
    timestamps = [t for t in timestamps if now - t < _RATE_WINDOW]
    if len(timestamps) >= _RATE_MAX:
        return False
    timestamps.append(now)
    _RATE_LIMIT[ip] = timestamps
    return True


def _validate_name(name: str) -> str:
    return name.strip()[:20] or "Player"


def _validate_avatar(avatar: str) -> str:
    return avatar if avatar in _VALID_AVATARS else "🦊"


def _validate_game_mode(mode: str) -> str:
    return mode if mode in ("Binary", "Typing") else "Binary"


# ── Socket.io async server ────────────────────────────────────────────────────
sio = socketio.AsyncServer(
    async_mode="asgi",
    cors_allowed_origins="*",
    ping_timeout=60,
    ping_interval=25,
)

# ── sid → (room_id, player_id) ────────────────────────────────────────────────
_sid_map: dict = {}   # sid -> {"room_id": str, "player_id": str}


# ── Helpers ───────────────────────────────────────────────────────────────────

def _gen_code() -> str:
    chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"
    return "".join(random.choices(chars, k=4))


async def _broadcast(room_id: str) -> None:
    """Send full authoritative state to every socket in the room."""
    room_dict = await db.get_room(room_id)
    players = await db.get_players(room_id)
    if room_dict:
        await sio.emit("state_update", {"room": room_dict, "players": players}, room=room_id)


# ── Room cleanup ───────────────────────────────────────────────────────────────

async def _cleanup_stale_rooms():
    """Periodically delete rooms that have been idle too long."""
    while True:
        await asyncio.sleep(300)  # every 5 min
        try:
            all_rooms = await db.get_all_rooms()
            now = time.time()
            for room in all_rooms:
                if room["status"] == "Lobby" and now - room.get("created_at", now) > _LOBBY_TIMEOUT:
                    await db.delete_room(room["id"])
                    print(f"[Cleanup] Deleted stale lobby {room['id']}")
                elif room["status"] == "Input" and now - room.get("updated_at", now) > _INPUT_TIMEOUT:
                    await db.update_room(room["id"], {"status": "Finished"})
                    room_dict = await db.get_room(room["id"])
                    if room_dict:
                        await sio.emit("state_update", {"room": room_dict, "players": []}, room=room["id"])
                    print(f"[Cleanup] Auto-finished stale room {room['id']}")
        except Exception as e:
            print(f"[Cleanup] Error: {e}")


# ── connect / disconnect ──────────────────────────────────────────────────────

@sio.event
async def connect(sid, environ):
    print(f"[Socket] connected: {sid}")


@sio.event
async def disconnect(sid):
    info = _sid_map.pop(sid, None)
    if not info:
        return
    print(f"[Socket] disconnected: {sid} — {info['player_id']} from {info['room_id']}")


# ── create_room ───────────────────────────────────────────────────────────────

@sio.event
async def create_room(sid, data: dict):
    try:
        if not _check_rate_limit(sid):
            await sio.emit("room_error", "Too many rooms created. Please wait.", to=sid)
            return

        code = _gen_code()
        while await db.get_room(code):
            code = _gen_code()

        host_id = f"host_{uuid.uuid4().hex[:8]}"
        game_mode = _validate_game_mode(data.get("gameMode", "Binary"))

        raw_qs = data.get("questions", [])
        if raw_qs:
            questions = [Question.from_dict(q) for q in raw_qs]
        else:
            questions = list(DEFAULT_BINARY if game_mode == "Binary" else DEFAULT_TYPING)

        room = Room(id=code, host_id=host_id, status="Lobby",
                    game_mode=game_mode, questions=questions)
        host = Player(id=host_id, room_id=code,
                      name=_validate_name(data.get("playerName", "Host")),
                      avatar=_validate_avatar(data.get("playerAvatar", "🦊")),
                      is_host=True)

        await db.create_room(room.to_dict())
        await db.add_player(host.to_dict())

        _sid_map[sid] = {"room_id": code, "player_id": host_id}
        await sio.enter_room(sid, code)

        players = await db.get_players(code)
        await sio.emit("room_joined",
                       {"room": room.to_dict(), "players": players, "myPlayerId": host_id},
                       to=sid)
        print(f"[Room] {code} created by {host.name}")

    except Exception as e:
        print(f"[create_room] error: {e}")
        await sio.emit("room_error", "Failed to create room. Please try again.", to=sid)


# ── join_room ─────────────────────────────────────────────────────────────────

@sio.event
async def join_room(sid, data: dict):
    try:
        room_id = data.get("roomId", "").upper().strip()
        room_dict = await db.get_room(room_id)

        if not room_dict:
            await sio.emit("room_error", f'Room "{room_id}" not found.', to=sid)
            return
        if room_dict["status"] != "Lobby":
            await sio.emit("room_error", "Game already started. Ask the host to restart.", to=sid)
            return

        players = await db.get_players(room_id)
        if len(players) >= 20:
            await sio.emit("room_error", "Room is full (20 players max).", to=sid)
            return

        guest_id = f"guest_{uuid.uuid4().hex[:8]}"
        guest = Player(id=guest_id, room_id=room_id,
                       name=_validate_name(data.get("playerName", "Player")),
                       avatar=_validate_avatar(data.get("playerAvatar", "🐱")))

        await db.add_player(guest.to_dict())
        _sid_map[sid] = {"room_id": room_id, "player_id": guest_id}
        await sio.enter_room(sid, room_id)

        all_players = await db.get_players(room_id)
        # Tell the joiner their state
        await sio.emit("room_joined",
                       {"room": room_dict, "players": all_players, "myPlayerId": guest_id},
                       to=sid)
        # Tell everyone else
        await sio.emit("state_update",
                       {"room": room_dict, "players": all_players},
                       room=room_id, skip_sid=sid)
        print(f"[Room] {guest.name} joined {room_id}")

    except Exception as e:
        print(f"[join_room] error: {e}")
        await sio.emit("room_error", "Failed to join room. Please try again.", to=sid)


# ── rejoin_room (handles page refresh / socket reconnect) ────────────────────

@sio.event
async def rejoin_room(sid, data: dict):
    """Called when a socket reconnects to an existing room."""
    try:
        room_id = data.get("roomId", "").upper().strip()
        player_id = data.get("playerId", "")

        room_dict = await db.get_room(room_id)
        if not room_dict:
            await sio.emit("room_error", f'Room "{room_id}" not found.', to=sid)
            return

        players = await db.get_players(room_id)
        player = next((p for p in players if p["id"] == player_id), None)

        if not player:
            # Player not in DB — redirect home to re-join properly
            await sio.emit("room_error", "Session expired. Please join again.", to=sid)
            return

        # Re-register this sid
        _sid_map[sid] = {"room_id": room_id, "player_id": player_id}
        await sio.enter_room(sid, room_id)

        # Send current full state to this player
        await sio.emit("room_joined",
                       {"room": room_dict, "players": players, "myPlayerId": player_id},
                       to=sid)
        print(f"[Room] {player['name']} rejoined {room_id}")

    except Exception as e:
        print(f"[rejoin_room] error: {e}")


@sio.event
async def start_game(sid):
    info = _sid_map.get(sid)
    if not info:
        return
    room_id, player_id = info["room_id"], info["player_id"]
    room_dict = await db.get_room(room_id)
    if not room_dict or room_dict["host_id"] != player_id:
        await sio.emit("room_error", "Only the host can start the game.", to=sid)
        return
    if room_dict["status"] != "Lobby":
        return
    await db.update_room(room_id, {"status": "Input"})
    await _broadcast(room_id)
    print(f"[Room] {room_id} — game started")


# ── submit_answer ─────────────────────────────────────────────────────────────

@sio.event
async def submit_answer(sid, data: dict):
    info = _sid_map.get(sid)
    if not info:
        return
    room_id, player_id = info["room_id"], info["player_id"]
    room_dict = await db.get_room(room_id)
    if not room_dict or room_dict["status"] != "Input":
        return

    players = await db.get_players(room_id)
    player = next((p for p in players if p["id"] == player_id), None)
    if not player:
        return

    q_id = str(data.get("questionId"))
    answer = str(data.get("answer", "")).strip()[:500]
    updated = {**player.get("answers", {}), q_id: answer}
    total = len(room_dict.get("questions", []))
    is_ready = len(updated) >= total

    await db.update_player(room_id, player_id, {"answers": updated, "is_ready": is_ready})
    await _broadcast(room_id)


# ── reveal_opinions ───────────────────────────────────────────────────────────

@sio.event
async def reveal_opinions(sid):
    info = _sid_map.get(sid)
    if not info:
        return
    room_id, player_id = info["room_id"], info["player_id"]
    room_dict = await db.get_room(room_id)
    if not room_dict or room_dict["host_id"] != player_id:
        await sio.emit("room_error", "Only the host can reveal.", to=sid)
        return

    players = await db.get_players(room_id)
    questions = room_dict.get("questions", [])
    for p in players:
        answers = dict(p.get("answers", {}))
        changed = False
        for q in questions:
            qid = str(q["id"])
            if qid not in answers:
                answers[qid] = random.choice(["A", "B"]) if room_dict["game_mode"] == "Binary" else q.get("option_a", "—")
                changed = True
        if changed:
            await db.update_player(room_id, p["id"], {"answers": answers, "is_ready": True})

    await db.update_room(room_id, {"status": "Finished", "current_question_id": 1})
    await _broadcast(room_id)
    print(f"[Room] {room_id} — opinions revealed")


# ── navigate_review ───────────────────────────────────────────────────────────

@sio.event
async def navigate_review(sid, data: dict):
    info = _sid_map.get(sid)
    if not info:
        return
    room_id, player_id = info["room_id"], info["player_id"]
    room_dict = await db.get_room(room_id)
    if not room_dict or room_dict["host_id"] != player_id:
        return

    total = len(room_dict.get("questions", []))
    cur = room_dict.get("current_question_id", 1)
    direction = data.get("direction", "next")

    if direction == "next" and cur < total:
        cur += 1
    elif direction == "prev" and cur > 1:
        cur -= 1

    await db.update_room(room_id, {"current_question_id": cur})
    await _broadcast(room_id)


# ── kick_player ───────────────────────────────────────────────────────────────

@sio.event
async def kick_player(sid, data: dict):
    info = _sid_map.get(sid)
    if not info:
        return
    room_id, player_id = info["room_id"], info["player_id"]
    room_dict = await db.get_room(room_id)
    if not room_dict or room_dict["host_id"] != player_id:
        return

    target_id = data.get("targetPlayerId")
    await db.remove_player(room_id, target_id)

    for s, i in list(_sid_map.items()):
        if i["room_id"] == room_id and i["player_id"] == target_id:
            await sio.emit("room_error", "You were removed by the host.", to=s)
            await sio.leave_room(s, room_id)
            _sid_map.pop(s, None)
            break

    await _broadcast(room_id)


# ── restart_room ──────────────────────────────────────────────────────────────

@sio.event
async def restart_room(sid):
    info = _sid_map.get(sid)
    if not info:
        return
    room_id, player_id = info["room_id"], info["player_id"]
    room_dict = await db.get_room(room_id)
    if not room_dict or room_dict["host_id"] != player_id:
        return

    await db.delete_room(room_id)
    await sio.emit("room_reset", {}, room=room_id)
    for s, i in list(_sid_map.items()):
        if i["room_id"] == room_id:
            _sid_map.pop(s, None)
    print(f"[Room] {room_id} — reset")
