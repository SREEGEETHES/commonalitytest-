<div align="center">
  <h1>🧩 Commonality Test</h1>
  <p><em>Real-time multiplayer icebreaker game</em></p>
</div>

A real-time party game where players answer opinion questions (binary A/B or free-text) and reveal everyone's answers together. Built with Python, FastAPI, and Socket.IO. Perfect for engaging people in long virtual meetings.

## Tech Stack

| Layer | Technology |
|---|---|
| Backend | Python 3.11+, FastAPI |
| Real-time | python-socketio (WebSocket + long-polling) |
| Database | MongoDB Atlas (Motor) — falls back to in-memory |
| Frontend | Jinja2 templates, Tailwind CSS, vanilla JS |

## Run Locally

**Prerequisites:** Python 3.11+

1. Install dependencies:
   ```bash
   pip install -r requirements.txt
   ```

2. Configure environment (optional — works without MongoDB using in-memory store):
   ```bash
   cp .env.example .env
   # Edit .env with your MongoDB Atlas URI if desired
   ```

3. Start the server:
   ```bash
   uvicorn app:socket_app --reload --port 8000
   ```

4. Open http://localhost:8000

## Deploy to Render

[![Deploy to Render](https://render.com/images/deploy-to-render-button.svg)](https://render.com/deploy)

Or push to a Git repo connected to Render with the settings in `render.yaml`.

## Environment Variables

| Variable | Required | Default | Description |
|---|---|---|---|
| `MONGODB_URI` | No | — | MongoDB Atlas connection string. Omit to use in-memory storage. |
| `MONGODB_DB` | No | `commonality_test` | Database name |
| `PORT` | No | `8000` | Server port (Render sets this automatically) |

## Game Flow

1. **Create a room** — Pick a name, avatar, game mode, and customize questions
2. **Share the code** — Other players enter the 4-character room code to join
3. **Answer questions** — Everyone answers opinion questions (A/B or free-text)
4. **Reveal** — The host reveals everyone's answers and the group discusses
