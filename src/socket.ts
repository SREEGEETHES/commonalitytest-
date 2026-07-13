/**
 * Singleton Socket.io client instance.
 *
 * Local dev  → Vite proxies /socket.io to localhost:3001 automatically
 * Production → VITE_SERVER_URL must be set to your Render backend URL
 *              e.g. https://commonality-test-server.onrender.com
 */
import { io, Socket } from 'socket.io-client';

// In production (Vercel), VITE_SERVER_URL must point to your Render backend.
// In development, leave it empty and Vite's proxy handles it.
const SOCKET_URL: string =
  (import.meta.env.VITE_SERVER_URL as string) ||
  (import.meta.env.DEV ? '' : window.location.origin);

export const socket: Socket = io(SOCKET_URL, {
  autoConnect: false,
  // Use websocket first, fall back to polling (Render supports both)
  transports: ['websocket', 'polling'],
  reconnectionAttempts: 5,
  reconnectionDelay: 2000,
  reconnectionDelayMax: 10000,
  timeout: 20000,
  // Required for cross-origin on Vercel → Render
  withCredentials: false,
});

// Dev helper — log connection lifecycle
if (import.meta.env.DEV) {
  socket.on('connect', () => console.log('[Socket] Connected:', socket.id));
  socket.on('disconnect', (r) => console.log('[Socket] Disconnected:', r));
  socket.on('connect_error', (e) => console.error('[Socket] Error:', e.message));
}
