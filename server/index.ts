/**
 * Commonality Test — Production Server
 * Express + Socket.io real-time game server.
 *
 * Socket Events (client → server):
 *   create_room     : host creates a new room
 *   join_room       : player joins an existing room
 *   leave_room      : player disconnects from room
 *   start_game      : host starts the answering phase
 *   submit_answer   : player submits their answer for a question
 *   reveal_opinions : host reveals all opinions (Finished phase)
 *   navigate_review : host navigates question slides during reveal
 *   kick_player     : host removes a player from the lobby
 *   restart_room    : host resets the room back to lobby
 *
 * Socket Events (server → client):
 *   room_joined     : confirms join with current room + players state
 *   room_error      : error string
 *   state_update    : full authoritative state { room, players }
 */

import express from 'express';
import http from 'http';
import path from 'path';
import cors from 'cors';
import dotenv from 'dotenv';
import { Server as SocketIOServer, Socket } from 'socket.io';
import { v4 as uuidv4 } from 'uuid';

import {
  initFirestore,
  createRoom,
  getRoom,
  getPlayers,
  updateRoom,
  updatePlayer,
  addPlayer,
  removePlayer,
  deleteRoom,
  pruneOldRooms,
} from './db';
import { Room, Player, Question, RoomStatus } from '../src/types';

dotenv.config();
initFirestore();

// ─── App Setup ────────────────────────────────────────────────────────────────

const app = express();
const httpServer = http.createServer(app);

const CLIENT_ORIGIN = process.env.CLIENT_ORIGIN ?? '*';

const io = new SocketIOServer(httpServer, {
  cors: {
    origin: CLIENT_ORIGIN,
    methods: ['GET', 'POST'],
  },
  // Longer ping timeout for slow mobile connections
  pingTimeout: 60000,
  pingInterval: 25000,
});

app.use(cors({ origin: CLIENT_ORIGIN }));
app.use(express.json());

// ─── Health check ─────────────────────────────────────────────────────────────

app.get('/api/health', (_req, res) => {
  res.json({ status: 'ok', time: new Date().toISOString() });
});

// ─── Helpers ──────────────────────────────────────────────────────────────────

/** Generate a 4-character room code like "X7KQ" */
function generateRoomCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let result = '';
  for (let i = 0; i < 4; i++) {
    result += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return result;
}

/** Broadcast full authoritative state to everyone in the room */
async function broadcastState(roomId: string) {
  const [room, players] = await Promise.all([getRoom(roomId), getPlayers(roomId)]);
  if (!room) return;
  io.to(roomId).emit('state_update', { room, players });
}

// ─── Socket.io Event Handlers ─────────────────────────────────────────────────

io.on('connection', (socket: Socket) => {
  console.log(`[Socket] Connected: ${socket.id}`);

  // ── CREATE ROOM ────────────────────────────────────────────────────────────
  socket.on(
    'create_room',
    async (payload: {
      playerName: string;
      playerAvatar: string;
      gameMode: 'Binary' | 'Typing';
      questions: Question[];
    }) => {
      try {
        let roomId = generateRoomCode();
        // Ensure unique code
        while (await getRoom(roomId)) {
          roomId = generateRoomCode();
        }

        const hostId = `host_${uuidv4().substring(0, 8)}`;

        const room: Room = {
          id: roomId,
          hostId,
          status: 'Lobby',
          gameMode: payload.gameMode,
          currentQuestionId: 1,
          targetPlayerId: '',
          timeRemaining: 60,
          questions: payload.questions,
          // @ts-ignore — extra metadata for pruning
          createdAt: new Date(),
        };

        const hostPlayer: Player = {
          id: hostId,
          roomId,
          name: payload.playerName || 'Host',
          avatar: payload.playerAvatar || '🦊',
          totalScore: 0,
          answers: {},
          guesses: {},
          isHost: true,
          isBot: false,
          isReady: false,
        };

        await createRoom(room);
        await addPlayer(hostPlayer);

        // Join the socket room
        socket.join(roomId);
        // Map this socket to the player so we can handle disconnects
        (socket as any)._roomId = roomId;
        (socket as any)._playerId = hostId;

        socket.emit('room_joined', { room, players: [hostPlayer], myPlayerId: hostId });
        console.log(`[Room] Created: ${roomId} by ${payload.playerName}`);
      } catch (err) {
        console.error('[create_room] error:', err);
        socket.emit('room_error', 'Failed to create room. Please try again.');
      }
    }
  );

  // ── JOIN ROOM ──────────────────────────────────────────────────────────────
  socket.on(
    'join_room',
    async (payload: { roomId: string; playerName: string; playerAvatar: string }) => {
      try {
        const roomId = payload.roomId.toUpperCase().trim();
        const room = await getRoom(roomId);

        if (!room) {
          socket.emit('room_error', `Room "${roomId}" not found. Check the code and try again.`);
          return;
        }
        if (room.status !== 'Lobby') {
          socket.emit('room_error', 'This game has already started. Ask the host to restart.');
          return;
        }

        const existingPlayers = await getPlayers(roomId);
        if (existingPlayers.length >= 20) {
          socket.emit('room_error', 'Room is full (20 players max).');
          return;
        }

        const guestId = `guest_${uuidv4().substring(0, 8)}`;
        const guestPlayer: Player = {
          id: guestId,
          roomId,
          name: payload.playerName || 'Player',
          avatar: payload.playerAvatar || '🐱',
          totalScore: 0,
          answers: {},
          guesses: {},
          isHost: false,
          isBot: false,
          isReady: false,
        };

        await addPlayer(guestPlayer);

        socket.join(roomId);
        (socket as any)._roomId = roomId;
        (socket as any)._playerId = guestId;

        const allPlayers = [...existingPlayers, guestPlayer];
        // Tell the joining player their ID + current full state
        socket.emit('room_joined', { room, players: allPlayers, myPlayerId: guestId });
        // Tell everyone else in the room about the new player
        socket.to(roomId).emit('state_update', { room, players: allPlayers });

        console.log(`[Room] ${payload.playerName} joined ${roomId}`);
      } catch (err) {
        console.error('[join_room] error:', err);
        socket.emit('room_error', 'Failed to join room. Please try again.');
      }
    }
  );

  // ── START GAME (answering phase) ───────────────────────────────────────────
  socket.on('start_game', async () => {
    try {
      const roomId: string = (socket as any)._roomId;
      const playerId: string = (socket as any)._playerId;
      if (!roomId) return;

      const room = await getRoom(roomId);
      if (!room || room.hostId !== playerId) {
        socket.emit('room_error', 'Only the host can start the game.');
        return;
      }
      if (room.status !== 'Lobby') return;

      await updateRoom(roomId, { status: 'Input' });
      await broadcastState(roomId);
      console.log(`[Room] ${roomId} — started answering phase`);
    } catch (err) {
      console.error('[start_game] error:', err);
    }
  });

  // ── SUBMIT ANSWER ──────────────────────────────────────────────────────────
  socket.on(
    'submit_answer',
    async (payload: { questionId: number; answer: string }) => {
      try {
        const roomId: string = (socket as any)._roomId;
        const playerId: string = (socket as any)._playerId;
        if (!roomId || !playerId) return;

        const room = await getRoom(roomId);
        if (!room || room.status !== 'Input') return;

        const players = await getPlayers(roomId);
        const player = players.find(p => p.id === playerId);
        if (!player) return;

        const updatedAnswers = { ...player.answers, [payload.questionId]: payload.answer };
        const totalQuestions = room.questions?.length ?? 0;
        const isReady = Object.keys(updatedAnswers).length >= totalQuestions;

        await updatePlayer(roomId, playerId, { answers: updatedAnswers, isReady });
        await broadcastState(roomId);
      } catch (err) {
        console.error('[submit_answer] error:', err);
      }
    }
  );

  // ── REVEAL OPINIONS ────────────────────────────────────────────────────────
  socket.on('reveal_opinions', async () => {
    try {
      const roomId: string = (socket as any)._roomId;
      const playerId: string = (socket as any)._playerId;
      if (!roomId) return;

      const room = await getRoom(roomId);
      if (!room || room.hostId !== playerId) {
        socket.emit('room_error', 'Only the host can reveal opinions.');
        return;
      }

      // Auto-fill any player who hasn't answered all questions
      const players = await getPlayers(roomId);
      const questions = room.questions ?? [];

      await Promise.all(
        players.map(async p => {
          const answers = { ...p.answers };
          let changed = false;
          questions.forEach(q => {
            if (!answers[q.id]) {
              answers[q.id] = room.gameMode === 'Binary'
                ? (Math.random() > 0.5 ? 'A' : 'B')
                : q.optionA || 'No answer';
              changed = true;
            }
          });
          if (changed) {
            await updatePlayer(roomId, p.id, { answers, isReady: true });
          }
        })
      );

      await updateRoom(roomId, { status: 'Finished', currentQuestionId: 1 });
      await broadcastState(roomId);
      console.log(`[Room] ${roomId} — opinions revealed`);
    } catch (err) {
      console.error('[reveal_opinions] error:', err);
    }
  });

  // ── NAVIGATE REVIEW ────────────────────────────────────────────────────────
  socket.on('navigate_review', async (payload: { direction: 'next' | 'prev' }) => {
    try {
      const roomId: string = (socket as any)._roomId;
      const playerId: string = (socket as any)._playerId;
      if (!roomId) return;

      const room = await getRoom(roomId);
      if (!room || room.hostId !== playerId) return;

      const questions = room.questions ?? [];
      const current = room.currentQuestionId ?? 1;
      let next = current;

      if (payload.direction === 'next' && current < questions.length) {
        next = current + 1;
      } else if (payload.direction === 'prev' && current > 1) {
        next = current - 1;
      }

      if (next !== current) {
        await updateRoom(roomId, { currentQuestionId: next });
        await broadcastState(roomId);
      }
    } catch (err) {
      console.error('[navigate_review] error:', err);
    }
  });

  // ── KICK PLAYER ────────────────────────────────────────────────────────────
  socket.on('kick_player', async (payload: { targetPlayerId: string }) => {
    try {
      const roomId: string = (socket as any)._roomId;
      const playerId: string = (socket as any)._playerId;
      if (!roomId) return;

      const room = await getRoom(roomId);
      if (!room || room.hostId !== playerId) return;

      await removePlayer(roomId, payload.targetPlayerId);

      // Tell the kicked player specifically
      const kickedSocket = [...io.sockets.sockets.values()].find(
        s => (s as any)._playerId === payload.targetPlayerId
      );
      kickedSocket?.emit('room_error', 'You were removed from the room by the host.');
      kickedSocket?.leave(roomId);

      await broadcastState(roomId);
    } catch (err) {
      console.error('[kick_player] error:', err);
    }
  });

  // ── RESTART ROOM ───────────────────────────────────────────────────────────
  socket.on('restart_room', async () => {
    try {
      const roomId: string = (socket as any)._roomId;
      const playerId: string = (socket as any)._playerId;
      if (!roomId) return;

      const room = await getRoom(roomId);
      if (!room || room.hostId !== playerId) return;

      await deleteRoom(roomId);

      // Tell all players the room was reset
      io.to(roomId).emit('room_reset');
      console.log(`[Room] ${roomId} — reset by host`);
    } catch (err) {
      console.error('[restart_room] error:', err);
    }
  });

  // ── DISCONNECT ─────────────────────────────────────────────────────────────
  socket.on('disconnect', async () => {
    const roomId: string = (socket as any)._roomId;
    const playerId: string = (socket as any)._playerId;

    if (!roomId || !playerId) return;

    try {
      const room = await getRoom(roomId);
      if (!room) return;

      if (room.hostId === playerId) {
        // Host left — notify everyone and clean up
        socket.to(roomId).emit('room_error', 'The host has left. The room has been closed.');
        await deleteRoom(roomId);
        console.log(`[Room] ${roomId} — deleted (host disconnected)`);
      } else {
        // Guest left — remove from room and notify others
        await removePlayer(roomId, playerId);
        await broadcastState(roomId);
        console.log(`[Room] ${roomId} — player ${playerId} disconnected`);
      }
    } catch (err) {
      console.error('[disconnect] error:', err);
    }
  });
});

// ─── Serve frontend for all other routes (SPA fallback) ───────────────────────
// Only active when NOT using Vercel for frontend (e.g. Railway/Render full-stack)
if (process.env.SERVE_STATIC === 'true') {
  const DIST_DIR = path.join(__dirname, '..', 'dist');
  const fs = require('fs');
  if (fs.existsSync(DIST_DIR)) {
    const expressStatic = require('express').static;
    app.use(expressStatic(DIST_DIR));
    app.get('*', (_req: any, res: any) => {
      res.sendFile(path.join(DIST_DIR, 'index.html'));
    });
  }
}

// ─── Periodic Cleanup ─────────────────────────────────────────────────────────

// Prune rooms older than 24h every 6 hours
setInterval(() => pruneOldRooms(), 6 * 60 * 60 * 1000);

// ─── Keep-alive ping (Render free tier) ───────────────────────────────────────
// Render free tier spins down after 15 min inactivity → ~30s cold start.
// This self-ping every 14 minutes keeps the process alive at zero cost.
if (process.env.NODE_ENV === 'production') {
  const SELF_URL = process.env.RENDER_EXTERNAL_URL ?? process.env.APP_URL;
  if (SELF_URL) {
    setInterval(async () => {
      try {
        const https = require('https');
        const http = require('http');
        const url = new URL(`${SELF_URL}/api/health`);
        const client = url.protocol === 'https:' ? https : http;
        client.get(url.toString(), (res: any) => {
          console.log(`[KeepAlive] ping → ${res.statusCode}`);
        }).on('error', (e: Error) => {
          console.warn('[KeepAlive] ping failed:', e.message);
        });
      } catch (e) {
        // Non-fatal — server still runs fine
      }
    }, 14 * 60 * 1000); // every 14 minutes
    console.log(`[KeepAlive] Self-ping active → ${SELF_URL}/api/health`);
  }
}

// ─── Start ────────────────────────────────────────────────────────────────────

const PORT = parseInt(process.env.PORT ?? '3001', 10);
httpServer.listen(PORT, () => {
  console.log(`[Server] Commonality Test running on port ${PORT}`);
  console.log(`[Server] Environment: ${process.env.NODE_ENV ?? 'development'}`);
});

export default app;
