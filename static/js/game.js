/**
 * game.js — Socket.io client for the room page.
 * Handles all real-time state and renders every screen.
 * Called via: initRoom('XXXX') in room.html
 */

let socket;
let myPlayerId = '';
let myRoomId = '';
let currentRoom = null;
let currentPlayers = [];
let wizardIndex = 0;
let myAnswers = {};

// ── Entry point ───────────────────────────────────────────────────────────────

function initRoom(roomId) {
  myRoomId = roomId;
  myPlayerId = sessionStorage.getItem('ct_player_id') || '';

  socket = io({ autoConnect: false, transports: ['websocket', 'polling'] });

  socket.on('connect', () => {
    console.log('[Socket] connected:', socket.id);
    // If we have a playerId from sessionStorage we were the one who just
    // created/joined — the server already knows us. Otherwise we might be
    // a returning visitor; nothing to do until they create/join via home page.
  });

  socket.on('room_joined', data => {
    myPlayerId = data.myPlayerId;
    sessionStorage.setItem('ct_player_id', myPlayerId);
    applyState(data.room, data.players);
  });

  socket.on('state_update', data => {
    applyState(data.room, data.players);
  });

  socket.on('room_reset', () => {
    sessionStorage.removeItem('ct_player_id');
    window.location.href = '/';
  });

  socket.on('room_error', msg => {
    alert(msg);
    window.location.href = '/';
  });

  socket.on('connect_error', () => {
    showScreen('connecting');
  });

  socket.connect();
}

// ── State machine ─────────────────────────────────────────────────────────────

function applyState(room, players) {
  currentRoom = room;
  currentPlayers = players;

  const me = players.find(p => p.id === myPlayerId);
  if (me) myAnswers = me.answers || {};

  if (room.status === 'Lobby')    { renderLobby(room, players); showScreen('lobby'); }
  else if (room.status === 'Input')    { renderInput(room, players); showScreen('input'); }
  else if (room.status === 'Finished') { renderResults(room, players); showScreen('results'); }

  // Show/hide restart button for host
  const isHost = room.host_id === myPlayerId;
  const rb = document.getElementById('restart-btn');
  if (rb) rb.classList.toggle('hidden', !isHost);
}

function showScreen(name) {
  ['connecting','lobby','input','results'].forEach(s => {
    const el = document.getElementById('screen-' + s);
    if (el) el.classList.toggle('hidden', s !== name);
  });
}

// ── Lobby screen ──────────────────────────────────────────────────────────────

function renderLobby(room, players) {
  const isHost = room.host_id === myPlayerId;

  document.getElementById('player-count').textContent = players.length;

  const badge = document.getElementById('ready-badge');
  if (players.length >= 2) {
    badge.textContent = 'Ready to start!';
    badge.className = 'text-[10px] font-bold px-2 py-0.5 rounded-full bg-green-50 text-green-700 border border-green-200';
  } else {
    badge.textContent = 'Need 2+ players';
    badge.className = 'text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-50 text-amber-700 border border-amber-200';
  }

  const list = document.getElementById('players-list');
  list.innerHTML = players.map(p => `
    <div class="flex items-center justify-between px-3 py-2.5 rounded-xl border ${p.id === myPlayerId ? 'bg-orange-50 border-orange-200' : 'bg-slate-50 border-slate-200'}">
      <div class="flex items-center gap-2.5">
        <span class="text-xl">${p.avatar}</span>
        <div class="flex items-center gap-1.5">
          <span class="text-xs font-bold text-slate-800">${esc(p.name)}</span>
          ${p.is_host ? '<span class="text-[9px] bg-orange-100 text-orange-600 font-bold px-1.5 py-0.5 rounded-full">HOST</span>' : ''}
          ${p.id === myPlayerId ? '<span class="text-[9px] bg-blue-100 text-blue-600 font-bold px-1.5 py-0.5 rounded-full">YOU</span>' : ''}
        </div>
      </div>
      ${isHost && !p.is_host ? `<button onclick="handleKick('${p.id}')" class="text-[10px] text-slate-300 hover:text-red-500 font-medium transition">Remove</button>` : ''}
    </div>`).join('');

  const startBtn = document.getElementById('start-btn');
  const guestWait = document.getElementById('guest-wait');
  if (isHost) {
    startBtn.classList.remove('hidden');
    startBtn.disabled = players.length < 2;
    startBtn.textContent = `▶ Start Game — ${players.length} Players`;
    guestWait.classList.add('hidden');
  } else {
    startBtn.classList.add('hidden');
    guestWait.classList.remove('hidden');
  }
}

// ── Input screen ──────────────────────────────────────────────────────────────

function renderInput(room, players) {
  const questions = room.questions || [];
  const total = questions.length;
  const answered = Object.keys(myAnswers).length;
  const allDone = answered >= total;
  const isHost = room.host_id === myPlayerId;

  // Progress
  document.getElementById('progress-bar').style.width = total > 0 ? `${(answered / total) * 100}%` : '0%';
  document.getElementById('progress-text').textContent = `${answered}/${total}`;

  // Question card or all-done card
  const card = document.getElementById('question-card');
  const doneCard = document.getElementById('all-done-card');

  if (allDone) {
    card.classList.add('hidden');
    doneCard.classList.remove('hidden');
    const readyCount = players.filter(p => p.is_ready).length;
    document.getElementById('waiting-text').textContent = `${readyCount}/${players.length} players ready`;
  } else {
    card.classList.remove('hidden');
    doneCard.classList.add('hidden');
    const q = questions[wizardIndex] || questions[0];
    if (q) renderQuestionCard(card, q, room.game_mode);
  }

  // Team status grid
  document.getElementById('team-status').innerHTML = players.map(p => `
    <div class="flex items-center gap-2 text-xs">
      <span>${p.avatar}</span>
      <span class="font-medium text-slate-700 truncate flex-1">${esc(p.name)}</span>
      ${p.is_ready
        ? '<span class="text-green-500 text-base flex-shrink-0">✓</span>'
        : '<span class="w-3.5 h-3.5 rounded-full border-2 border-slate-200 flex-shrink-0 inline-block"></span>'}
    </div>`).join('');

  // Host reveal button
  const revealBtn = document.getElementById('reveal-btn');
  if (isHost) {
    revealBtn.classList.remove('hidden');
    const readyCount = players.filter(p => p.is_ready).length;
    revealBtn.textContent = `⚡ Reveal Opinions (${readyCount}/${players.length} ready)`;
  } else {
    revealBtn.classList.add('hidden');
  }
}

function renderQuestionCard(card, q, gameMode) {
  const isAnswered = myAnswers[String(q.id)];
  card.innerHTML = `
    <div class="flex items-center justify-between">
      <span class="text-[10px] font-bold text-slate-400 uppercase tracking-wider">${esc(q.category)}</span>
      <span class="text-[10px] font-mono text-slate-400">Q${q.id}</span>
    </div>
    <p class="text-base font-bold text-slate-900 leading-snug">${esc(q.text)}</p>
    ${gameMode === 'Binary' ? renderBinaryOptions(q, isAnswered) : renderTypingInput(q, isAnswered)}
    <div class="flex justify-between pt-1">
      <button onclick="prevQuestion()" ${wizardIndex===0?'disabled':''} class="text-xs text-slate-400 hover:text-slate-700 disabled:opacity-0 flex items-center gap-1">← Back</button>
      ${isAnswered && wizardIndex < (currentRoom?.questions?.length||1)-1
        ? `<button onclick="nextQuestion()" class="text-xs text-orange-500 font-bold flex items-center gap-1">Next →</button>`
        : ''}
    </div>`;
}

function renderBinaryOptions(q, selected) {
  return ['A','B'].map(opt => {
    const label = opt === 'A' ? q.option_a : q.option_b;
    const active = selected === opt;
    return `<button onclick="pickBinary('${q.id}','${opt}')"
      class="w-full p-3.5 rounded-xl border-2 text-left transition ${active ? 'bg-orange-50 border-orange-500' : 'bg-slate-50 border-slate-200 hover:border-orange-300'}">
      <span class="text-[10px] font-black block mb-1 ${active ? 'text-orange-500' : 'text-slate-400'}">${opt}</span>
      <span class="text-sm font-bold text-slate-800">${esc(label)}</span>
    </button>`;
  }).join('');
}

function renderTypingInput(q, existing) {
  return `
    <textarea id="typing-input" placeholder="Type your answer…" rows="3"
      class="w-full bg-slate-50 border border-slate-200 rounded-xl px-4 py-3 text-sm resize-none transition"
    >${esc(existing || '')}</textarea>
    <button onclick="submitTyping('${q.id}')" class="w-full py-2.5 bg-orange-500 hover:bg-orange-600 text-white rounded-xl text-sm font-bold transition flex items-center justify-center gap-2">
      ✓ Submit Answer
    </button>`;
}

// ── Results screen ────────────────────────────────────────────────────────────

function renderResults(room, players) {
  const questions = room.questions || [];
  const isHost = room.host_id === myPlayerId;
  const idx = (room.current_question_id || 1) - 1;
  const q = questions[idx];

  if (!q) return;

  document.getElementById('results-heading').textContent = `Question ${idx + 1} of ${questions.length}`;

  // Dots
  document.getElementById('dot-nav').innerHTML = questions.map((_,i) =>
    `<div class="w-2 h-2 rounded-full transition ${i===idx ? 'bg-orange-500' : 'bg-slate-300'}"></div>`
  ).join('');

  // Results card
  const card = document.getElementById('results-card');
  card.innerHTML = `
    <p class="text-[10px] font-bold text-slate-400 uppercase tracking-wider mb-1">${esc(q.category)}</p>
    <p class="text-lg font-bold text-slate-900 leading-snug mb-5">${esc(q.text)}</p>
    ${room.game_mode === 'Binary' ? renderBinaryResults(q, players) : renderTypingResults(q, players)}`;

  // Host controls
  const prevBtn = document.getElementById('prev-btn');
  const nextBtn = document.getElementById('next-btn');
  const guestMsg = document.getElementById('guest-nav-msg');
  const exportBtn = document.getElementById('export-btn');
  const newGameBtn = document.getElementById('new-game-btn');

  if (isHost) {
    prevBtn.classList.toggle('hidden', idx === 0);
    prevBtn.classList.toggle('flex', idx > 0);
    nextBtn.classList.toggle('hidden', idx >= questions.length - 1);
    nextBtn.classList.toggle('flex', idx < questions.length - 1);
    guestMsg.classList.add('hidden');
    newGameBtn.classList.remove('hidden');
    newGameBtn.classList.add('flex');
    if (room.game_mode === 'Typing') {
      exportBtn.classList.remove('hidden');
      exportBtn.classList.add('flex');
    }
  } else {
    prevBtn.classList.add('hidden');
    nextBtn.classList.add('hidden');
    guestMsg.classList.remove('hidden');
  }
}

function renderBinaryResults(q, players) {
  return ['A','B'].map(opt => {
    const answered = players.filter(p => p.answers && p.answers[String(q.id)] === opt);
    const pct = players.length > 0 ? Math.round((answered.length / players.length) * 100) : 0;
    const label = opt === 'A' ? q.option_a : q.option_b;
    const colA = opt === 'A';
    return `
      <div class="space-y-2">
        <div class="p-3 rounded-xl border-2 ${colA ? 'bg-blue-50 border-blue-200' : 'bg-purple-50 border-purple-200'}">
          <span class="text-[10px] font-black ${colA ? 'text-blue-500' : 'text-purple-500'}">${opt}</span>
          <p class="text-sm font-bold text-slate-800 mt-0.5">${esc(label)}</p>
          <p class="text-2xl font-black text-slate-700 mt-1">${pct}%</p>
          <div class="w-full bg-white/60 rounded-full h-1.5 mt-2">
            <div class="h-1.5 rounded-full ${colA ? 'bg-blue-400' : 'bg-purple-400'}" style="width:${pct}%"></div>
          </div>
        </div>
        <div class="space-y-1 pl-1">
          ${answered.map(p => `
            <div class="flex items-center gap-1.5 text-xs text-slate-600">
              <span>${p.avatar}</span><span class="font-medium">${esc(p.name)}</span>
            </div>`).join('')}
        </div>
      </div>`;
  }).join('<div></div>').replace('<div></div>','');
  // wrap in grid
  return `<div class="grid grid-cols-2 gap-4">${['A','B'].map(opt => {
    const answered = players.filter(p => p.answers && p.answers[String(q.id)] === opt);
    const pct = players.length > 0 ? Math.round((answered.length / players.length) * 100) : 0;
    const label = opt === 'A' ? q.option_a : q.option_b;
    const colA = opt === 'A';
    return `
      <div class="space-y-2">
        <div class="p-3 rounded-xl border-2 ${colA ? 'bg-blue-50 border-blue-200' : 'bg-purple-50 border-purple-200'}">
          <span class="text-[10px] font-black ${colA ? 'text-blue-500' : 'text-purple-500'}">${opt}</span>
          <p class="text-sm font-bold text-slate-800 mt-0.5">${esc(label)}</p>
          <p class="text-2xl font-black text-slate-700 mt-1">${pct}%</p>
          <div class="w-full bg-white/60 rounded-full h-1.5 mt-2">
            <div class="h-1.5 rounded-full ${colA ? 'bg-blue-400' : 'bg-purple-400'}" style="width:${pct}%"></div>
          </div>
        </div>
        <div class="space-y-1 pl-1">
          ${answered.map(p => `<div class="flex items-center gap-1.5 text-xs text-slate-600"><span>${p.avatar}</span><span class="font-medium">${esc(p.name)}</span></div>`).join('')}
        </div>
      </div>`;
  }).join('')}</div>`;
}

function renderTypingResults(q, players) {
  const answered = players.filter(p => p.answers && p.answers[String(q.id)]);
  if (!answered.length) return '<p class="text-sm text-slate-400 italic">No answers yet.</p>';
  return `<div class="space-y-2.5">${answered.map(p => `
    <div class="flex gap-3 items-start p-3 bg-slate-50 rounded-xl border border-slate-200">
      <span class="text-2xl flex-shrink-0 mt-0.5">${p.avatar}</span>
      <div>
        <p class="text-[10px] font-bold text-slate-500">${esc(p.name)}</p>
        <p class="text-sm text-slate-800 font-medium mt-0.5">${esc(p.answers[String(q.id)])}</p>
      </div>
    </div>`).join('')}</div>`;
}

// ── Socket event emitters ─────────────────────────────────────────────────────

function handleStart() { socket.emit('start_game'); }
function handleReveal() { socket.emit('reveal_opinions'); }
function handleNav(dir) { socket.emit('navigate_review', { direction: dir }); }
function handleKick(id) { socket.emit('kick_player', { targetPlayerId: id }); }
function handleRestart() { socket.emit('restart_room'); }

function pickBinary(questionId, option) {
  myAnswers[String(questionId)] = option;
  socket.emit('submit_answer', { questionId, answer: option });
  // Auto-advance
  const questions = currentRoom?.questions || [];
  if (wizardIndex < questions.length - 1) {
    wizardIndex++;
  }
  renderInput(currentRoom, currentPlayers);
}

function submitTyping(questionId) {
  const ta = document.getElementById('typing-input');
  const val = ta ? ta.value.trim() : '';
  if (!val) return;
  myAnswers[String(questionId)] = val;
  socket.emit('submit_answer', { questionId, answer: val });
  const questions = currentRoom?.questions || [];
  if (wizardIndex < questions.length - 1) {
    wizardIndex++;
  }
  renderInput(currentRoom, currentPlayers);
}

function prevQuestion() {
  if (wizardIndex > 0) { wizardIndex--; renderInput(currentRoom, currentPlayers); }
}
function nextQuestion() {
  const total = currentRoom?.questions?.length || 0;
  if (wizardIndex < total - 1) { wizardIndex++; renderInput(currentRoom, currentPlayers); }
}

// ── Export ────────────────────────────────────────────────────────────────────

function handleExport() {
  const room = currentRoom;
  if (!room) return;
  let text = `Commonality Test — Room ${room.id}\n${'='.repeat(40)}\n\n`;
  (room.questions || []).forEach((q, i) => {
    text += `Q${i+1}. ${q.text}\n\n`;
    currentPlayers.filter(p => p.answers && p.answers[String(q.id)]).forEach((p, pi) => {
      text += `  ${pi===0?'→':' '} ${p.name}: ${p.answers[String(q.id)]}\n`;
    });
    text += '\n';
  });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type: 'text/plain' }));
  a.download = `Team_Opinions_${room.id}.txt`;
  a.click();
}

// ── Utils ─────────────────────────────────────────────────────────────────────

function esc(s) {
  return String(s || '')
    .replace(/&/g,'&amp;').replace(/</g,'&lt;')
    .replace(/>/g,'&gt;').replace(/"/g,'&quot;');
}

function copyLink() {
  navigator.clipboard.writeText(window.location.href)
    .then(() => alert('Invite link copied!'))
    .catch(() => alert('Link: ' + window.location.href));
}
