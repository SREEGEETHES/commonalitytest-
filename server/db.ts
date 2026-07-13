/**
 * Firestore database service.
 * Handles all read/write operations for rooms and players.
 * Falls back to in-memory store if Firebase credentials are not configured.
 */

import * as admin from 'firebase-admin';
import { Room, Player } from '../src/types';

// ─── Firebase Initialization ────────────────────────────────────────────────

let db: admin.firestore.Firestore | null = null;

export function initFirestore() {
  // Skip if already initialized
  if (admin.apps.length > 0) {
    db = admin.firestore();
    return;
  }

  const projectId = process.env.FIREBASE_PROJECT_ID;
  const clientEmail = process.env.FIREBASE_CLIENT_EMAIL;
  // Private key comes from env with escaped newlines
  const privateKey = process.env.FIREBASE_PRIVATE_KEY?.replace(/\\n/g, '\n');

  if (projectId && clientEmail && privateKey) {
    admin.initializeApp({
      credential: admin.credential.cert({ projectId, clientEmail, privateKey }),
    });
    db = admin.firestore();
    console.log('[DB] Connected to Firestore project:', projectId);
  } else {
    console.warn('[DB] Firebase credentials not found — using in-memory store. Set FIREBASE_PROJECT_ID, FIREBASE_CLIENT_EMAIL, FIREBASE_PRIVATE_KEY in .env');
  }
}

// ─── In-Memory Fallback Store ────────────────────────────────────────────────
// Used during local development without Firebase credentials

const memoryRooms = new Map<string, Room>();
const memoryPlayers = new Map<string, Player[]>(); // roomId -> players[]

// ─── Room Operations ─────────────────────────────────────────────────────────

export async function createRoom(room: Room): Promise<void> {
  if (db) {
    await db.collection('rooms').doc(room.id).set(room);
  } else {
    memoryRooms.set(room.id, room);
    memoryPlayers.set(room.id, []);
  }
}

export async function getRoom(roomId: string): Promise<Room | null> {
  if (db) {
    const doc = await db.collection('rooms').doc(roomId).get();
    return doc.exists ? (doc.data() as Room) : null;
  }
  return memoryRooms.get(roomId) ?? null;
}

export async function updateRoom(roomId: string, updates: Partial<Room>): Promise<void> {
  if (db) {
    await db.collection('rooms').doc(roomId).update(updates as admin.firestore.UpdateData<Room>);
  } else {
    const existing = memoryRooms.get(roomId);
    if (existing) memoryRooms.set(roomId, { ...existing, ...updates });
  }
}

export async function deleteRoom(roomId: string): Promise<void> {
  if (db) {
    const batch = db.batch();
    // Delete all players in the room
    const playersSnap = await db.collection('rooms').doc(roomId).collection('players').get();
    playersSnap.forEach(doc => batch.delete(doc.ref));
    batch.delete(db.collection('rooms').doc(roomId));
    await batch.commit();
  } else {
    memoryRooms.delete(roomId);
    memoryPlayers.delete(roomId);
  }
}

// ─── Player Operations ────────────────────────────────────────────────────────

export async function addPlayer(player: Player): Promise<void> {
  if (db) {
    await db
      .collection('rooms')
      .doc(player.roomId)
      .collection('players')
      .doc(player.id)
      .set(player);
  } else {
    const list = memoryPlayers.get(player.roomId) ?? [];
    const exists = list.some(p => p.id === player.id);
    if (!exists) {
      list.push(player);
      memoryPlayers.set(player.roomId, list);
    }
  }
}

export async function getPlayers(roomId: string): Promise<Player[]> {
  if (db) {
    const snap = await db
      .collection('rooms')
      .doc(roomId)
      .collection('players')
      .get();
    return snap.docs.map(d => d.data() as Player);
  }
  return memoryPlayers.get(roomId) ?? [];
}

export async function updatePlayer(roomId: string, playerId: string, updates: Partial<Player>): Promise<void> {
  if (db) {
    await db
      .collection('rooms')
      .doc(roomId)
      .collection('players')
      .doc(playerId)
      .update(updates as admin.firestore.UpdateData<Player>);
  } else {
    const list = memoryPlayers.get(roomId) ?? [];
    const idx = list.findIndex(p => p.id === playerId);
    if (idx !== -1) {
      list[idx] = { ...list[idx], ...updates };
      memoryPlayers.set(roomId, list);
    }
  }
}

export async function removePlayer(roomId: string, playerId: string): Promise<void> {
  if (db) {
    await db
      .collection('rooms')
      .doc(roomId)
      .collection('players')
      .doc(playerId)
      .delete();
  } else {
    const list = memoryPlayers.get(roomId) ?? [];
    memoryPlayers.set(roomId, list.filter(p => p.id !== playerId));
  }
}

// ─── Cleanup Helpers ──────────────────────────────────────────────────────────

/**
 * Delete rooms older than `maxAgeMs` milliseconds (default 24h).
 * Call this periodically to keep Firestore lean.
 */
export async function pruneOldRooms(maxAgeMs = 24 * 60 * 60 * 1000): Promise<void> {
  if (!db) return;
  const cutoff = admin.firestore.Timestamp.fromMillis(Date.now() - maxAgeMs);
  const snap = await db.collection('rooms').where('createdAt', '<', cutoff).get();
  const batch = db.batch();
  snap.forEach(doc => batch.delete(doc.ref));
  await batch.commit();
  console.log(`[DB] Pruned ${snap.size} stale rooms`);
}
