"""
MongoDB async database layer using Motor.
Falls back to in-memory store if MONGODB_URI is not configured.
"""
import os
import time
from typing import Dict, List, Optional

# ── In-memory fallback (used when MONGODB_URI is not set) ────────────────────
_mem_rooms: Dict[str, dict] = {}
_mem_players: Dict[str, List[dict]] = {}   # room_id -> [player_dict, ...]

# ── Motor client (lazy initialised on first use) ──────────────────────────────
_db = None


def _get_db():
    global _db
    if _db is not None:
        return _db
    uri = os.getenv("MONGODB_URI", "").strip()
    if not uri:
        return None
    try:
        from motor.motor_asyncio import AsyncIOMotorClient
        db_name = os.getenv("MONGODB_DB", "commonality_test")
        client = AsyncIOMotorClient(uri, serverSelectionTimeoutMS=5000)
        _db = client[db_name]
        print(f"[DB] Connected to MongoDB › {db_name}")
    except Exception as e:
        print(f"[DB] MongoDB connection failed: {e} — using in-memory store")
        return None
    return _db


# ── Room CRUD ─────────────────────────────────────────────────────────────────

async def create_room(room: dict) -> None:
    now = time.time()
    doc = {**room, "created_at": now, "updated_at": now}
    db = _get_db()
    if db is not None:
        await db.rooms.insert_one({**doc, "_id": room["id"]})
    else:
        _mem_rooms[room["id"]] = doc
        _mem_players.setdefault(room["id"], [])


async def get_room(room_id: str) -> Optional[dict]:
    db = _get_db()
    if db is not None:
        doc = await db.rooms.find_one({"_id": room_id})
        if doc:
            doc.pop("_id", None)
        return doc
    return _mem_rooms.get(room_id)


async def get_all_rooms() -> List[dict]:
    db = _get_db()
    if db is not None:
        docs = []
        async for doc in db.rooms.find({}):
            doc.pop("_id", None)
            docs.append(doc)
        return docs
    return list(_mem_rooms.values())


async def update_room(room_id: str, updates: dict) -> None:
    now = time.time()
    updates_with_ts = {**updates, "updated_at": now}
    db = _get_db()
    if db is not None:
        await db.rooms.update_one({"_id": room_id}, {"$set": updates_with_ts})
    else:
        if room_id in _mem_rooms:
            _mem_rooms[room_id].update(updates_with_ts)


async def delete_room(room_id: str) -> None:
    db = _get_db()
    if db is not None:
        await db.rooms.delete_one({"_id": room_id})
        await db.players.delete_many({"room_id": room_id})
    else:
        _mem_rooms.pop(room_id, None)
        _mem_players.pop(room_id, None)


# ── Player CRUD ───────────────────────────────────────────────────────────────

async def add_player(player: dict) -> None:
    db = _get_db()
    if db is not None:
        await db.players.insert_one({**player, "_id": player["id"]})
    else:
        lst = _mem_players.setdefault(player["room_id"], [])
        if not any(p["id"] == player["id"] for p in lst):
            lst.append(player)


async def get_players(room_id: str) -> List[dict]:
    db = _get_db()
    if db is not None:
        docs = []
        async for doc in db.players.find({"room_id": room_id}):
            doc.pop("_id", None)
            docs.append(doc)
        return docs
    return list(_mem_players.get(room_id, []))


async def update_player(room_id: str, player_id: str, updates: dict) -> None:
    db = _get_db()
    if db is not None:
        await db.players.update_one({"_id": player_id}, {"$set": updates})
    else:
        for p in _mem_players.get(room_id, []):
            if p["id"] == player_id:
                p.update(updates)
                break


async def remove_player(room_id: str, player_id: str) -> None:
    db = _get_db()
    if db is not None:
        await db.players.delete_one({"_id": player_id})
    else:
        lst = _mem_players.get(room_id, [])
        _mem_players[room_id] = [p for p in lst if p["id"] != player_id]
