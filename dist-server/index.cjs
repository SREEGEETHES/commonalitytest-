var __create = Object.create;
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __getProtoOf = Object.getPrototypeOf;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};
var __copyProps = (to, from, except, desc) => {
  if (from && typeof from === "object" || typeof from === "function") {
    for (let key of __getOwnPropNames(from))
      if (!__hasOwnProp.call(to, key) && key !== except)
        __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
  }
  return to;
};
var __toESM = (mod, isNodeMode, target) => (target = mod != null ? __create(__getProtoOf(mod)) : {}, __copyProps(
  // If the importer is in node compatibility mode or this is not an ESM
  // file that has been converted to a CommonJS file using a Babel-
  // compatible transform (i.e. "__esModule" has not been set), then set
  // "default" to the CommonJS "module.exports" for node compatibility.
  isNodeMode || !mod || !mod.__esModule ? __defProp(target, "default", { value: mod, enumerable: true }) : target,
  mod
));
var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);

// server/index.ts
var index_exports = {};
__export(index_exports, {
  default: () => index_default
});
module.exports = __toCommonJS(index_exports);
var import_express = __toESM(require("express"), 1);
var import_http = __toESM(require("http"), 1);
var import_path = __toESM(require("path"), 1);
var import_cors = __toESM(require("cors"), 1);
var import_dotenv = __toESM(require("dotenv"), 1);
var import_socket = require("socket.io");
var import_uuid = require("uuid");

// server/db.ts
var admin = __toESM(require("firebase-admin"), 1);
var db = null;
function initFirestore() {
  if (admin.apps.length > 0) {
    db = admin.firestore();
    return;
  }
  const projectId = process.env.FIREBASE_PROJECT_ID;
  const clientEmail = process.env.FIREBASE_CLIENT_EMAIL;
  const privateKey = process.env.FIREBASE_PRIVATE_KEY?.replace(/\\n/g, "\n");
  if (projectId && clientEmail && privateKey) {
    admin.initializeApp({
      credential: admin.credential.cert({ projectId, clientEmail, privateKey })
    });
    db = admin.firestore();
    console.log("[DB] Connected to Firestore project:", projectId);
  } else {
    console.warn("[DB] Firebase credentials not found \u2014 using in-memory store. Set FIREBASE_PROJECT_ID, FIREBASE_CLIENT_EMAIL, FIREBASE_PRIVATE_KEY in .env");
  }
}
var memoryRooms = /* @__PURE__ */ new Map();
var memoryPlayers = /* @__PURE__ */ new Map();
async function createRoom(room) {
  if (db) {
    await db.collection("rooms").doc(room.id).set(room);
  } else {
    memoryRooms.set(room.id, room);
    memoryPlayers.set(room.id, []);
  }
}
async function getRoom(roomId) {
  if (db) {
    const doc = await db.collection("rooms").doc(roomId).get();
    return doc.exists ? doc.data() : null;
  }
  return memoryRooms.get(roomId) ?? null;
}
async function updateRoom(roomId, updates) {
  if (db) {
    await db.collection("rooms").doc(roomId).update(updates);
  } else {
    const existing = memoryRooms.get(roomId);
    if (existing) memoryRooms.set(roomId, { ...existing, ...updates });
  }
}
async function deleteRoom(roomId) {
  if (db) {
    const batch = db.batch();
    const playersSnap = await db.collection("rooms").doc(roomId).collection("players").get();
    playersSnap.forEach((doc) => batch.delete(doc.ref));
    batch.delete(db.collection("rooms").doc(roomId));
    await batch.commit();
  } else {
    memoryRooms.delete(roomId);
    memoryPlayers.delete(roomId);
  }
}
async function addPlayer(player) {
  if (db) {
    await db.collection("rooms").doc(player.roomId).collection("players").doc(player.id).set(player);
  } else {
    const list = memoryPlayers.get(player.roomId) ?? [];
    const exists = list.some((p) => p.id === player.id);
    if (!exists) {
      list.push(player);
      memoryPlayers.set(player.roomId, list);
    }
  }
}
async function getPlayers(roomId) {
  if (db) {
    const snap = await db.collection("rooms").doc(roomId).collection("players").get();
    return snap.docs.map((d) => d.data());
  }
  return memoryPlayers.get(roomId) ?? [];
}
async function updatePlayer(roomId, playerId, updates) {
  if (db) {
    await db.collection("rooms").doc(roomId).collection("players").doc(playerId).update(updates);
  } else {
    const list = memoryPlayers.get(roomId) ?? [];
    const idx = list.findIndex((p) => p.id === playerId);
    if (idx !== -1) {
      list[idx] = { ...list[idx], ...updates };
      memoryPlayers.set(roomId, list);
    }
  }
}
async function removePlayer(roomId, playerId) {
  if (db) {
    await db.collection("rooms").doc(roomId).collection("players").doc(playerId).delete();
  } else {
    const list = memoryPlayers.get(roomId) ?? [];
    memoryPlayers.set(roomId, list.filter((p) => p.id !== playerId));
  }
}
async function pruneOldRooms(maxAgeMs = 24 * 60 * 60 * 1e3) {
  if (!db) return;
  const cutoff = admin.firestore.Timestamp.fromMillis(Date.now() - maxAgeMs);
  const snap = await db.collection("rooms").where("createdAt", "<", cutoff).get();
  const batch = db.batch();
  snap.forEach((doc) => batch.delete(doc.ref));
  await batch.commit();
  console.log(`[DB] Pruned ${snap.size} stale rooms`);
}

// server/index.ts
import_dotenv.default.config();
initFirestore();
var app = (0, import_express.default)();
var httpServer = import_http.default.createServer(app);
var CLIENT_ORIGIN = process.env.CLIENT_ORIGIN ?? "*";
var io = new import_socket.Server(httpServer, {
  cors: {
    origin: CLIENT_ORIGIN,
    methods: ["GET", "POST"]
  },
  // Longer ping timeout for slow mobile connections
  pingTimeout: 6e4,
  pingInterval: 25e3
});
app.use((0, import_cors.default)({ origin: CLIENT_ORIGIN }));
app.use(import_express.default.json());
app.get("/api/health", (_req, res) => {
  res.json({ status: "ok", time: (/* @__PURE__ */ new Date()).toISOString() });
});
function generateRoomCode() {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let result = "";
  for (let i = 0; i < 4; i++) {
    result += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return result;
}
async function broadcastState(roomId) {
  const [room, players] = await Promise.all([getRoom(roomId), getPlayers(roomId)]);
  if (!room) return;
  io.to(roomId).emit("state_update", { room, players });
}
io.on("connection", (socket) => {
  console.log(`[Socket] Connected: ${socket.id}`);
  socket.on(
    "create_room",
    async (payload) => {
      try {
        let roomId = generateRoomCode();
        while (await getRoom(roomId)) {
          roomId = generateRoomCode();
        }
        const hostId = `host_${(0, import_uuid.v4)().substring(0, 8)}`;
        const room = {
          id: roomId,
          hostId,
          status: "Lobby",
          gameMode: payload.gameMode,
          currentQuestionId: 1,
          targetPlayerId: "",
          timeRemaining: 60,
          questions: payload.questions,
          // @ts-ignore — extra metadata for pruning
          createdAt: /* @__PURE__ */ new Date()
        };
        const hostPlayer = {
          id: hostId,
          roomId,
          name: payload.playerName || "Host",
          avatar: payload.playerAvatar || "\u{1F98A}",
          totalScore: 0,
          answers: {},
          guesses: {},
          isHost: true,
          isBot: false,
          isReady: false
        };
        await createRoom(room);
        await addPlayer(hostPlayer);
        socket.join(roomId);
        socket._roomId = roomId;
        socket._playerId = hostId;
        socket.emit("room_joined", { room, players: [hostPlayer], myPlayerId: hostId });
        console.log(`[Room] Created: ${roomId} by ${payload.playerName}`);
      } catch (err) {
        console.error("[create_room] error:", err);
        socket.emit("room_error", "Failed to create room. Please try again.");
      }
    }
  );
  socket.on(
    "join_room",
    async (payload) => {
      try {
        const roomId = payload.roomId.toUpperCase().trim();
        const room = await getRoom(roomId);
        if (!room) {
          socket.emit("room_error", `Room "${roomId}" not found. Check the code and try again.`);
          return;
        }
        if (room.status !== "Lobby") {
          socket.emit("room_error", "This game has already started. Ask the host to restart.");
          return;
        }
        const existingPlayers = await getPlayers(roomId);
        if (existingPlayers.length >= 20) {
          socket.emit("room_error", "Room is full (20 players max).");
          return;
        }
        const guestId = `guest_${(0, import_uuid.v4)().substring(0, 8)}`;
        const guestPlayer = {
          id: guestId,
          roomId,
          name: payload.playerName || "Player",
          avatar: payload.playerAvatar || "\u{1F431}",
          totalScore: 0,
          answers: {},
          guesses: {},
          isHost: false,
          isBot: false,
          isReady: false
        };
        await addPlayer(guestPlayer);
        socket.join(roomId);
        socket._roomId = roomId;
        socket._playerId = guestId;
        const allPlayers = [...existingPlayers, guestPlayer];
        socket.emit("room_joined", { room, players: allPlayers, myPlayerId: guestId });
        socket.to(roomId).emit("state_update", { room, players: allPlayers });
        console.log(`[Room] ${payload.playerName} joined ${roomId}`);
      } catch (err) {
        console.error("[join_room] error:", err);
        socket.emit("room_error", "Failed to join room. Please try again.");
      }
    }
  );
  socket.on("start_game", async () => {
    try {
      const roomId = socket._roomId;
      const playerId = socket._playerId;
      if (!roomId) return;
      const room = await getRoom(roomId);
      if (!room || room.hostId !== playerId) {
        socket.emit("room_error", "Only the host can start the game.");
        return;
      }
      if (room.status !== "Lobby") return;
      await updateRoom(roomId, { status: "Input" });
      await broadcastState(roomId);
      console.log(`[Room] ${roomId} \u2014 started answering phase`);
    } catch (err) {
      console.error("[start_game] error:", err);
    }
  });
  socket.on(
    "submit_answer",
    async (payload) => {
      try {
        const roomId = socket._roomId;
        const playerId = socket._playerId;
        if (!roomId || !playerId) return;
        const room = await getRoom(roomId);
        if (!room || room.status !== "Input") return;
        const players = await getPlayers(roomId);
        const player = players.find((p) => p.id === playerId);
        if (!player) return;
        const updatedAnswers = { ...player.answers, [payload.questionId]: payload.answer };
        const totalQuestions = room.questions?.length ?? 0;
        const isReady = Object.keys(updatedAnswers).length >= totalQuestions;
        await updatePlayer(roomId, playerId, { answers: updatedAnswers, isReady });
        await broadcastState(roomId);
      } catch (err) {
        console.error("[submit_answer] error:", err);
      }
    }
  );
  socket.on("reveal_opinions", async () => {
    try {
      const roomId = socket._roomId;
      const playerId = socket._playerId;
      if (!roomId) return;
      const room = await getRoom(roomId);
      if (!room || room.hostId !== playerId) {
        socket.emit("room_error", "Only the host can reveal opinions.");
        return;
      }
      const players = await getPlayers(roomId);
      const questions = room.questions ?? [];
      await Promise.all(
        players.map(async (p) => {
          const answers = { ...p.answers };
          let changed = false;
          questions.forEach((q) => {
            if (!answers[q.id]) {
              answers[q.id] = room.gameMode === "Binary" ? Math.random() > 0.5 ? "A" : "B" : q.optionA || "No answer";
              changed = true;
            }
          });
          if (changed) {
            await updatePlayer(roomId, p.id, { answers, isReady: true });
          }
        })
      );
      await updateRoom(roomId, { status: "Finished", currentQuestionId: 1 });
      await broadcastState(roomId);
      console.log(`[Room] ${roomId} \u2014 opinions revealed`);
    } catch (err) {
      console.error("[reveal_opinions] error:", err);
    }
  });
  socket.on("navigate_review", async (payload) => {
    try {
      const roomId = socket._roomId;
      const playerId = socket._playerId;
      if (!roomId) return;
      const room = await getRoom(roomId);
      if (!room || room.hostId !== playerId) return;
      const questions = room.questions ?? [];
      const current = room.currentQuestionId ?? 1;
      let next = current;
      if (payload.direction === "next" && current < questions.length) {
        next = current + 1;
      } else if (payload.direction === "prev" && current > 1) {
        next = current - 1;
      }
      if (next !== current) {
        await updateRoom(roomId, { currentQuestionId: next });
        await broadcastState(roomId);
      }
    } catch (err) {
      console.error("[navigate_review] error:", err);
    }
  });
  socket.on("kick_player", async (payload) => {
    try {
      const roomId = socket._roomId;
      const playerId = socket._playerId;
      if (!roomId) return;
      const room = await getRoom(roomId);
      if (!room || room.hostId !== playerId) return;
      await removePlayer(roomId, payload.targetPlayerId);
      const kickedSocket = [...io.sockets.sockets.values()].find(
        (s) => s._playerId === payload.targetPlayerId
      );
      kickedSocket?.emit("room_error", "You were removed from the room by the host.");
      kickedSocket?.leave(roomId);
      await broadcastState(roomId);
    } catch (err) {
      console.error("[kick_player] error:", err);
    }
  });
  socket.on("restart_room", async () => {
    try {
      const roomId = socket._roomId;
      const playerId = socket._playerId;
      if (!roomId) return;
      const room = await getRoom(roomId);
      if (!room || room.hostId !== playerId) return;
      await deleteRoom(roomId);
      io.to(roomId).emit("room_reset");
      console.log(`[Room] ${roomId} \u2014 reset by host`);
    } catch (err) {
      console.error("[restart_room] error:", err);
    }
  });
  socket.on("disconnect", async () => {
    const roomId = socket._roomId;
    const playerId = socket._playerId;
    if (!roomId || !playerId) return;
    try {
      const room = await getRoom(roomId);
      if (!room) return;
      if (room.hostId === playerId) {
        socket.to(roomId).emit("room_error", "The host has left. The room has been closed.");
        await deleteRoom(roomId);
        console.log(`[Room] ${roomId} \u2014 deleted (host disconnected)`);
      } else {
        await removePlayer(roomId, playerId);
        await broadcastState(roomId);
        console.log(`[Room] ${roomId} \u2014 player ${playerId} disconnected`);
      }
    } catch (err) {
      console.error("[disconnect] error:", err);
    }
  });
});
if (process.env.SERVE_STATIC === "true") {
  const DIST_DIR = import_path.default.join(__dirname, "..", "dist");
  const fs = require("fs");
  if (fs.existsSync(DIST_DIR)) {
    const expressStatic = require("express").static;
    app.use(expressStatic(DIST_DIR));
    app.get("*", (_req, res) => {
      res.sendFile(import_path.default.join(DIST_DIR, "index.html"));
    });
  }
}
setInterval(() => pruneOldRooms(), 6 * 60 * 60 * 1e3);
if (process.env.NODE_ENV === "production") {
  const SELF_URL = process.env.RENDER_EXTERNAL_URL ?? process.env.APP_URL;
  if (SELF_URL) {
    setInterval(async () => {
      try {
        const https = require("https");
        const http2 = require("http");
        const url = new URL(`${SELF_URL}/api/health`);
        const client = url.protocol === "https:" ? https : http2;
        client.get(url.toString(), (res) => {
          console.log(`[KeepAlive] ping \u2192 ${res.statusCode}`);
        }).on("error", (e) => {
          console.warn("[KeepAlive] ping failed:", e.message);
        });
      } catch (e) {
      }
    }, 14 * 60 * 1e3);
    console.log(`[KeepAlive] Self-ping active \u2192 ${SELF_URL}/api/health`);
  }
}
var PORT = parseInt(process.env.PORT ?? "3001", 10);
httpServer.listen(PORT, () => {
  console.log(`[Server] Commonality Test running on port ${PORT}`);
  console.log(`[Server] Environment: ${process.env.NODE_ENV ?? "development"}`);
});
var index_default = app;
