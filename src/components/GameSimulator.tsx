/**
 * GameSimulator — Real multiplayer version.
 * All game state is authoritative on the server.
 * This component only handles UI and emits socket events.
 */
import React, { useState, useEffect, useCallback } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  Users, Play, RefreshCw, PlusCircle, Trash2,
  ArrowRight, ArrowLeft, Download, Flame, Lightbulb,
  CheckCircle2, Zap, Info, Lock, ChevronRight, ChevronLeft,
  User, Star, Shield, HelpCircle
} from 'lucide-react';
import { socket } from '../socket';
import { Room, Player, Question } from '../types';

// ─── Default Questions ────────────────────────────────────────────────────────

const DEFAULT_BINARY_QUESTIONS: Question[] = [
  { id: 1, text: "How do you view pineapple on pizza?", optionA: "Delicious topping!", optionB: "Absolute food crime", category: "Food & Drink" },
  { id: 2, text: "Tabs or Spaces for code indentation?", optionA: "Tabs (Elegant & adjustable)", optionB: "Spaces (Precise & uniform)", category: "Tech Trivia" },
  { id: 3, text: "What is your default sleep schedule?", optionA: "Early Bird (Productive mornings)", optionB: "Night Owl (Creativity after dark)", category: "Lifestyle" },
  { id: 4, text: "If you could only have one pet for life:", optionA: "A loyal dog", optionB: "An independent cat", category: "Animals" },
  { id: 5, text: "Your dream holiday destination is:", optionA: "Sunny beach resort", optionB: "Cozy mountain cabin", category: "Travel" },
];

const DEFAULT_TYPING_QUESTIONS: Question[] = [
  { id: 1, text: "What is your absolute worst pet peeve in remote video calls?", optionA: "Talking while muted", optionB: "Echo from bad audio", category: "Work Culture" },
  { id: 2, text: "If you were gifted $1,000,000 today, what is the very first thing you would buy?", optionA: "A dream home in the forest", optionB: "Fly first class to Tokyo", category: "Life & Dreams" },
  { id: 3, text: "What is your most controversial, non-technical opinion?", optionA: "Cereal goes before the milk", optionB: "Going to the cinema alone is elite", category: "Controversial" },
  { id: 4, text: "What's the funniest Slack/Teams status message you've ever seen?", optionA: "Away - fixing what I broke", optionB: "AFK - negotiating with my pet", category: "Work Culture" },
  { id: 5, text: "If you had to eat one single food for the rest of your life, what would it be?", optionA: "Warm pepperoni pizza", optionB: "Gourmet boba tea & cookies", category: "Food & Drink" },
];

const AVATARS = ['🦊', '🐱', '🐨', '🐼', '🦄', '🦖', '🦁', '🦉', '👽', '👾'];

// ─── Component ────────────────────────────────────────────────────────────────

export const GameSimulator: React.FC = () => {
  // Tab on start screen
  const [activeTab, setActiveTab] = useState<'create' | 'join'>('create');

  // Authoritative game state from server
  const [room, setRoom] = useState<Room | null>(null);
  const [players, setPlayers] = useState<Player[]>([]);
  const [myPlayerId, setMyPlayerId] = useState<string>('');

  // Player profile
  const [playerName, setPlayerName] = useState('');
  const [playerAvatar, setPlayerAvatar] = useState('🦊');

  // Join screen
  const [joinCode, setJoinCode] = useState('');

  // Create screen
  const [selectedGameMode, setSelectedGameMode] = useState<'Binary' | 'Typing'>('Binary');
  const [configuredQuestions, setConfiguredQuestions] = useState<Question[]>(DEFAULT_BINARY_QUESTIONS);

  // Answer wizard
  const [currentWizardIndex, setCurrentWizardIndex] = useState(0);
  const [myAnswers, setMyAnswers] = useState<Record<number, string>>({});
  const [customTypedInput, setCustomTypedInput] = useState('');
  const [isLastQuestionLocked, setIsLastQuestionLocked] = useState(false);

  // UI state
  const [errorMsg, setErrorMsg] = useState('');
  const [isConnecting, setIsConnecting] = useState(false);

  const sessionQuestions = room?.questions ?? [];
  const isHost = room?.hostId === myPlayerId;
  const me = players.find(p => p.id === myPlayerId);
  const activeReviewIndex = (room?.currentQuestionId ?? 1) - 1;
  const activeReviewQuestion = sessionQuestions[activeReviewIndex];

  // Sync default questions when mode changes
  useEffect(() => {
    setConfiguredQuestions(
      selectedGameMode === 'Binary' ? [...DEFAULT_BINARY_QUESTIONS] : [...DEFAULT_TYPING_QUESTIONS]
    );
  }, [selectedGameMode]);

  // ── Socket event listeners ─────────────────────────────────────────────────
  useEffect(() => {
    // Server sends this after create_room or join_room
    socket.on('room_joined', (data: { room: Room; players: Player[]; myPlayerId: string }) => {
      setRoom(data.room);
      setPlayers(data.players);
      setMyPlayerId(data.myPlayerId);
      setIsConnecting(false);
      setErrorMsg('');
      // Restore my own answers if server has them (re-join scenario)
      const me = data.players.find(p => p.id === data.myPlayerId);
      if (me) setMyAnswers(me.answers ?? {});
    });

    // Server broadcasts this whenever state changes
    socket.on('state_update', (data: { room: Room; players: Player[] }) => {
      setRoom(data.room);
      setPlayers(data.players);
      // Keep local answer state in sync
      setMyPlayerId(currentId => {
        const me = data.players.find(p => p.id === currentId);
        if (me) setMyAnswers(me.answers ?? {});
        return currentId;
      });
    });

    // Host reset or kicked
    socket.on('room_reset', () => {
      handleFullReset();
    });

    // Server errors
    socket.on('room_error', (msg: string) => {
      setErrorMsg(msg);
      setIsConnecting(false);
    });

    socket.on('connect_error', () => {
      setErrorMsg('Cannot connect to server. Check your internet connection.');
      setIsConnecting(false);
    });

    return () => {
      socket.off('room_joined');
      socket.off('state_update');
      socket.off('room_reset');
      socket.off('room_error');
      socket.off('connect_error');
    };
  }, []);

  // ── Actions ────────────────────────────────────────────────────────────────

  const handleCreateRoom = useCallback(() => {
    if (!playerName.trim()) { setErrorMsg('Please enter your name.'); return; }
    setErrorMsg('');
    setIsConnecting(true);
    if (!socket.connected) socket.connect();
    socket.emit('create_room', {
      playerName: playerName.trim(),
      playerAvatar,
      gameMode: selectedGameMode,
      questions: configuredQuestions,
    });
  }, [playerName, playerAvatar, selectedGameMode, configuredQuestions]);

  const handleJoinRoom = useCallback(() => {
    if (!playerName.trim()) { setErrorMsg('Please enter your name.'); return; }
    if (!joinCode.trim()) { setErrorMsg('Please enter a room code.'); return; }
    setErrorMsg('');
    setIsConnecting(true);
    if (!socket.connected) socket.connect();
    socket.emit('join_room', {
      roomId: joinCode.toUpperCase().trim(),
      playerName: playerName.trim(),
      playerAvatar,
    });
  }, [playerName, playerAvatar, joinCode]);

  const handleStartGame = useCallback(() => {
    socket.emit('start_game');
  }, []);

  const handleSaveWizardAnswer = useCallback((answer: string, isFinalLock = true) => {
    const question = sessionQuestions[currentWizardIndex];
    if (!question) return;
    const updated = { ...myAnswers, [question.id]: answer };
    setMyAnswers(updated);
    socket.emit('submit_answer', { questionId: question.id, answer });

    if (currentWizardIndex < sessionQuestions.length - 1) {
      setCustomTypedInput('');
      setCurrentWizardIndex(i => i + 1);
    } else if (isFinalLock) {
      setIsLastQuestionLocked(true);
    }
  }, [sessionQuestions, currentWizardIndex, myAnswers]);

  const handleSelectBinaryOption = useCallback((option: 'A' | 'B') => {
    if (currentWizardIndex === sessionQuestions.length - 1) {
      handleSaveWizardAnswer(option, false);
    } else {
      handleSaveWizardAnswer(option, true);
    }
  }, [currentWizardIndex, sessionQuestions.length, handleSaveWizardAnswer]);

  const handleRevealOpinions = useCallback(() => {
    socket.emit('reveal_opinions');
  }, []);

  const handleNavigateReview = useCallback((direction: 'next' | 'prev') => {
    socket.emit('navigate_review', { direction });
  }, []);

  const handleKickPlayer = useCallback((targetPlayerId: string) => {
    socket.emit('kick_player', { targetPlayerId });
  }, []);

  const handleRestart = useCallback(() => {
    socket.emit('restart_room');
  }, []);

  const handleFullReset = useCallback(() => {
    socket.disconnect();
    setRoom(null);
    setPlayers([]);
    setMyPlayerId('');
    setMyAnswers({});
    setCurrentWizardIndex(0);
    setIsLastQuestionLocked(false);
    setCustomTypedInput('');
    setJoinCode('');
    setErrorMsg('');
    setIsConnecting(false);
  }, []);

  const handleDownloadOpinions = useCallback(() => {
    if (!room) return;
    let text = '';
    sessionQuestions.forEach((q, i) => {
      text += `Q${i + 1}. ${q.text}\n\n`;
      players.filter(p => p.answers[q.id]).forEach((p, pi) => {
        text += `${pi === 0 ? 'A.' : '  '} ${p.name} — ${p.answers[q.id]}\n`;
      });
      text += '\n';
    });
    const blob = new Blob([text], { type: 'text/plain;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Team_Opinions_Room_${room.id}.txt`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  }, [room, sessionQuestions, players]);

  // Auto-advance wizard index to first unanswered question when game starts
  useEffect(() => {
    if (room?.status === 'Input') {
      const firstUnanswered = sessionQuestions.findIndex(q => !myAnswers[q.id]);
      setCurrentWizardIndex(firstUnanswered === -1 ? sessionQuestions.length - 1 : firstUnanswered);
      setIsLastQuestionLocked(firstUnanswered === -1);
    }
  }, [room?.status]);

  // ── Render ─────────────────────────────────────────────────────────────────

  return (
    <div className="bg-mint-base border-4 border-orange-vibrant rounded-2xl shadow-xl overflow-hidden flex flex-col min-h-[600px] text-slate-900 font-sans">

      {/* Top bar */}
      <div className="bg-white border-b-2 border-orange-vibrant px-6 py-4 flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-orange-vibrant flex items-center justify-center font-display font-black text-white shadow-md shadow-orange-vibrant/30">CT</div>
          <div>
            <h1 className="font-display font-bold text-slate-900 text-sm tracking-tight flex items-center gap-1.5">
              Commonality Test
              <span className="text-[10px] bg-orange-vibrant/10 text-orange-vibrant font-bold px-2 py-0.5 rounded-full border border-orange-vibrant/20 uppercase tracking-wide">Live</span>
            </h1>
            <p className="text-[10px] text-slate-500 font-medium">Real-time team icebreaker</p>
          </div>
        </div>
        {room && (
          <div className="flex items-center gap-3">
            <span className="font-mono text-xs text-slate-700 bg-slate-50 px-2.5 py-1 rounded border border-slate-200">
              ROOM: <span className="text-orange-vibrant font-black">{room.id}</span>
            </span>
            {isHost && (
              <button onClick={handleRestart} className="p-1.5 rounded-lg bg-white border border-slate-200 hover:bg-slate-50 text-slate-500 transition cursor-pointer" title="Reset Room">
                <RefreshCw className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        )}
      </div>

      {/* Body */}
      <div className="flex-1 p-6 overflow-y-auto bg-slate-50/40">
        <AnimatePresence mode="wait">
          {!room ? (
            <StartScreen
              key="start"
              activeTab={activeTab} setActiveTab={setActiveTab}
              playerName={playerName} setPlayerName={setPlayerName}
              playerAvatar={playerAvatar} setPlayerAvatar={setPlayerAvatar}
              joinCode={joinCode} setJoinCode={setJoinCode}
              selectedGameMode={selectedGameMode} setSelectedGameMode={setSelectedGameMode}
              configuredQuestions={configuredQuestions} setConfiguredQuestions={setConfiguredQuestions}
              onCreateRoom={handleCreateRoom} onJoinRoom={handleJoinRoom}
              errorMsg={errorMsg} isConnecting={isConnecting}
            />
          ) : room.status === 'Lobby' ? (
            <LobbyScreen
              key="lobby"
              room={room} players={players} myPlayerId={myPlayerId}
              isHost={isHost}
              onStart={handleStartGame}
              onKick={handleKickPlayer}
            />
          ) : room.status === 'Input' ? (
            <InputScreen
              key="input"
              room={room} players={players} myPlayerId={myPlayerId}
              sessionQuestions={sessionQuestions}
              currentWizardIndex={currentWizardIndex}
              setCurrentWizardIndex={setCurrentWizardIndex}
              myAnswers={myAnswers}
              customTypedInput={customTypedInput} setCustomTypedInput={setCustomTypedInput}
              isLastQuestionLocked={isLastQuestionLocked}
              onSelectBinary={handleSelectBinaryOption}
              onSaveAnswer={handleSaveWizardAnswer}
              onReveal={handleRevealOpinions}
              isHost={isHost}
            />
          ) : (
            <ResultsScreen
              key="results"
              room={room} players={players}
              sessionQuestions={sessionQuestions}
              activeReviewIndex={activeReviewIndex}
              activeReviewQuestion={activeReviewQuestion}
              isHost={isHost}
              onNavigate={handleNavigateReview}
              onDownload={handleDownloadOpinions}
              onRestart={handleFullReset}
            />
          )}
        </AnimatePresence>
      </div>
    </div>
  );
};

// ─── StartScreen ──────────────────────────────────────────────────────────────

interface StartScreenProps {
  activeTab: 'create' | 'join'; setActiveTab: (t: 'create' | 'join') => void;
  playerName: string; setPlayerName: (n: string) => void;
  playerAvatar: string; setPlayerAvatar: (a: string) => void;
  joinCode: string; setJoinCode: (c: string) => void;
  selectedGameMode: 'Binary' | 'Typing'; setSelectedGameMode: (m: 'Binary' | 'Typing') => void;
  configuredQuestions: Question[]; setConfiguredQuestions: (q: Question[] | ((prev: Question[]) => Question[])) => void;
  onCreateRoom: () => void; onJoinRoom: () => void;
  errorMsg: string; isConnecting: boolean;
}

const StartScreen: React.FC<StartScreenProps> = ({
  activeTab, setActiveTab, playerName, setPlayerName, playerAvatar, setPlayerAvatar,
  joinCode, setJoinCode, selectedGameMode, setSelectedGameMode,
  configuredQuestions, setConfiguredQuestions, onCreateRoom, onJoinRoom,
  errorMsg, isConnecting,
}) => (
  <motion.div
    initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -16 }}
    className="max-w-lg mx-auto py-2 space-y-5"
  >
    {/* Tabs */}
    <div className="flex bg-white p-1 rounded-xl border border-slate-200 gap-1 shadow-sm">
      {(['create', 'join'] as const).map(tab => (
        <button key={tab} onClick={() => setActiveTab(tab)}
          className={`flex-1 py-2 text-xs font-bold rounded-lg transition flex items-center justify-center gap-1.5 cursor-pointer ${activeTab === tab ? 'bg-orange-vibrant text-white shadow-sm' : 'text-slate-600 hover:text-slate-900'}`}>
          {tab === 'create' ? <><PlusCircle className="w-3.5 h-3.5" /><span>Create Room</span></> : <><Users className="w-3.5 h-3.5" /><span>Join Room</span></>}
        </button>
      ))}
    </div>

    {/* Error */}
    {errorMsg && (
      <div className="bg-red-50 border border-red-200 text-red-700 text-xs font-medium px-4 py-2.5 rounded-xl">{errorMsg}</div>
    )}

    {/* Profile */}
    <div className="bg-white p-5 rounded-2xl border border-slate-200 space-y-4 shadow-sm">
      <span className="text-[10px] uppercase font-bold text-slate-400 tracking-wider block">Your Profile</span>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div>
          <label className="block text-xs font-bold text-slate-700 mb-1">Your Name</label>
          <input type="text" value={playerName} onChange={e => setPlayerName(e.target.value)}
            placeholder="e.g. Sarah" maxLength={14}
            className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-xs font-semibold focus:outline-none focus:border-orange-vibrant transition" />
        </div>
        <div>
          <label className="block text-xs font-bold text-slate-700 mb-1">Avatar</label>
          <div className="grid grid-cols-5 gap-1.5">
            {AVATARS.map(emoji => (
              <button key={emoji} onClick={() => setPlayerAvatar(emoji)}
                className={`text-base p-1.5 rounded-lg transition cursor-pointer border ${playerAvatar === emoji ? 'bg-orange-vibrant/10 border-orange-vibrant scale-105' : 'bg-slate-50 border-slate-100 hover:bg-slate-100'}`}>
                {emoji}
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>

    {/* Create / Join form */}
    {activeTab === 'create' ? (
      <div className="bg-white p-5 rounded-2xl border border-slate-200 space-y-5 shadow-sm">
        <span className="text-[10px] uppercase font-bold text-slate-400 tracking-wider block">Room Settings</span>
        <div>
          <label className="block text-xs font-bold text-slate-700 mb-2">Game Mode</label>
          <div className="grid grid-cols-2 gap-3">
            {(['Binary', 'Typing'] as const).map(mode => (
              <button key={mode} onClick={() => setSelectedGameMode(mode)}
                className={`p-3 rounded-xl border text-left transition cursor-pointer ${selectedGameMode === mode ? 'bg-orange-vibrant/10 border-orange-vibrant' : 'bg-slate-50 border-slate-200 hover:bg-slate-100'}`}>
                <div className="font-bold text-xs text-slate-900">{mode === 'Binary' ? 'Binary Quiz (A/B)' : 'Free-Text Typing'}</div>
                <div className="text-[10px] text-slate-500 mt-1 leading-snug">
                  {mode === 'Binary' ? 'Quick-fire A/B choices. Shows split breakdown.' : 'Everyone writes custom answers. Shows full list.'}
                </div>
              </button>
            ))}
          </div>
        </div>

        {/* Question configurator */}
        <div className="pt-3 border-t border-slate-100 space-y-3">
          <div className="flex items-center justify-between">
            <label className="text-xs font-bold text-slate-800 uppercase tracking-wider">Questions ({configuredQuestions.length})</label>
            <button type="button" onClick={() => {
              const nextId = configuredQuestions.length + 1;
              setConfiguredQuestions(prev => [...prev, { id: nextId, text: `New Question #${nextId}`, optionA: 'Option A', optionB: 'Option B', category: 'Custom' }]);
            }} className="text-xs text-orange-vibrant font-bold flex items-center gap-1 cursor-pointer hover:text-orange-600">
              <PlusCircle className="w-3.5 h-3.5" /><span>Add</span>
            </button>
          </div>
          <div className="space-y-2 max-h-44 overflow-y-auto pr-1">
            {configuredQuestions.map((q, idx) => (
              <div key={q.id} className="p-2.5 bg-slate-50 rounded-lg border border-slate-200 space-y-2">
                <div className="flex items-center gap-2">
                  <span className="text-[9px] bg-slate-200 text-slate-600 font-mono font-bold px-1.5 py-0.5 rounded">Q{idx + 1}</span>
                  <input type="text" value={q.text} onChange={e => {
                    const v = e.target.value;
                    setConfiguredQuestions(prev => prev.map(item => item.id === q.id ? { ...item, text: v } : item));
                  }} className="flex-1 bg-transparent text-xs text-slate-800 font-medium border-b border-slate-200 focus:border-orange-vibrant focus:outline-none" />
                  <button type="button" disabled={configuredQuestions.length <= 1} onClick={() => {
                    setConfiguredQuestions(prev => prev.filter(item => item.id !== q.id).map((item, i) => ({ ...item, id: i + 1 })));
                  }} className="text-slate-400 hover:text-rose-600 disabled:opacity-20 cursor-pointer"><Trash2 className="w-3 h-3" /></button>
                </div>
                {selectedGameMode === 'Binary' && (
                  <div className="grid grid-cols-2 gap-2 pl-6">
                    <input type="text" value={q.optionA} placeholder="Option A" onChange={e => { const v = e.target.value; setConfiguredQuestions(prev => prev.map(item => item.id === q.id ? { ...item, optionA: v } : item)); }} className="bg-white text-[10px] px-2 py-0.5 rounded border border-slate-200 text-slate-700" />
                    <input type="text" value={q.optionB} placeholder="Option B" onChange={e => { const v = e.target.value; setConfiguredQuestions(prev => prev.map(item => item.id === q.id ? { ...item, optionB: v } : item)); }} className="bg-white text-[10px] px-2 py-0.5 rounded border border-slate-200 text-slate-700" />
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>

        <button onClick={onCreateRoom} disabled={isConnecting}
          className="w-full py-2.5 bg-orange-vibrant hover:bg-orange-600 disabled:opacity-60 text-white rounded-xl text-sm font-bold transition shadow-md flex items-center justify-center gap-1.5 cursor-pointer">
          {isConnecting ? <><RefreshCw className="w-4 h-4 animate-spin" /><span>Connecting…</span></> : <><Play className="w-4 h-4 fill-current" /><span>Create Room</span></>}
        </button>
      </div>
    ) : (
      <div className="bg-white p-5 rounded-2xl border border-slate-200 space-y-4 shadow-sm">
        <span className="text-[10px] uppercase font-bold text-slate-400 tracking-wider block">Enter Room Code</span>
        <input type="text" value={joinCode} onChange={e => setJoinCode(e.target.value.toUpperCase())}
          placeholder="e.g. X7KQ" maxLength={4}
          className="w-full text-center text-2xl font-black tracking-[0.4em] bg-slate-50 border-2 border-slate-200 focus:border-orange-vibrant rounded-xl px-4 py-3 focus:outline-none transition uppercase" />
        <button onClick={onJoinRoom} disabled={isConnecting}
          className="w-full py-2.5 bg-orange-vibrant hover:bg-orange-600 disabled:opacity-60 text-white rounded-xl text-sm font-bold transition shadow-md flex items-center justify-center gap-1.5 cursor-pointer">
          {isConnecting ? <><RefreshCw className="w-4 h-4 animate-spin" /><span>Joining…</span></> : <><Users className="w-4 h-4" /><span>Join Room</span></>}
        </button>
      </div>
    )}
  </motion.div>
);

// ─── LobbyScreen ─────────────────────────────────────────────────────────────

interface LobbyScreenProps {
  room: Room; players: Player[]; myPlayerId: string; isHost: boolean;
  onStart: () => void; onKick: (id: string) => void;
}

const LobbyScreen: React.FC<LobbyScreenProps> = ({ room, players, myPlayerId, isHost, onStart, onKick }) => (
  <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -16 }} className="max-w-lg mx-auto space-y-5">
    {/* Room code banner */}
    <div className="bg-white border-2 border-orange-vibrant/30 rounded-2xl p-5 text-center">
      <p className="text-xs font-bold text-slate-500 uppercase tracking-wider mb-1">Share this code to invite players</p>
      <div className="text-5xl font-black tracking-[0.3em] text-orange-vibrant my-2">{room.id}</div>
      <p className="text-[10px] text-slate-400">Others join at the same URL and enter this code</p>
    </div>

    {/* Players list */}
    <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-2 shadow-sm">
      <div className="flex items-center justify-between mb-3">
        <span className="text-xs font-bold text-slate-700 uppercase tracking-wider">Players ({players.length}/20)</span>
        <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${players.length >= 2 ? 'bg-green-50 text-green-700 border border-green-200' : 'bg-amber-50 text-amber-700 border border-amber-200'}`}>
          {players.length >= 2 ? 'Ready to start' : 'Need 2+ players'}
        </span>
      </div>
      {players.map(p => (
        <div key={p.id} className={`flex items-center justify-between px-3 py-2.5 rounded-xl border ${p.id === myPlayerId ? 'bg-orange-vibrant/5 border-orange-vibrant/30' : 'bg-slate-50 border-slate-200'}`}>
          <div className="flex items-center gap-2.5">
            <span className="text-xl">{p.avatar}</span>
            <div>
              <span className="text-xs font-bold text-slate-800">{p.name}</span>
              {p.isHost && <span className="ml-1.5 text-[9px] bg-orange-vibrant/10 text-orange-vibrant font-bold px-1.5 py-0.5 rounded-full">HOST</span>}
              {p.id === myPlayerId && <span className="ml-1.5 text-[9px] bg-blue-50 text-blue-600 font-bold px-1.5 py-0.5 rounded-full">YOU</span>}
            </div>
          </div>
          {isHost && p.id !== myPlayerId && (
            <button onClick={() => onKick(p.id)} className="text-[10px] text-slate-400 hover:text-red-500 font-medium transition cursor-pointer">Remove</button>
          )}
        </div>
      ))}
    </div>

    {/* Host controls */}
    {isHost ? (
      <button onClick={onStart} disabled={players.length < 2}
        className="w-full py-3 bg-orange-vibrant hover:bg-orange-600 disabled:opacity-50 text-white rounded-xl font-bold transition shadow-md flex items-center justify-center gap-2 cursor-pointer">
        <Play className="w-4 h-4 fill-current" /><span>Start Game — {players.length} Players</span>
      </button>
    ) : (
      <div className="text-center py-3 text-sm text-slate-500 font-medium animate-pulse">
        Waiting for the host to start the game…
      </div>
    )}
  </motion.div>
);

// ─── InputScreen ─────────────────────────────────────────────────────────────

interface InputScreenProps {
  room: Room; players: Player[]; myPlayerId: string;
  sessionQuestions: Question[];
  currentWizardIndex: number; setCurrentWizardIndex: (i: number) => void;
  myAnswers: Record<number, string>;
  customTypedInput: string; setCustomTypedInput: (v: string) => void;
  isLastQuestionLocked: boolean;
  onSelectBinary: (o: 'A' | 'B') => void;
  onSaveAnswer: (a: string, lock?: boolean) => void;
  onReveal: () => void;
  isHost: boolean;
}

const InputScreen: React.FC<InputScreenProps> = ({
  room, players, myPlayerId, sessionQuestions, currentWizardIndex, setCurrentWizardIndex,
  myAnswers, customTypedInput, setCustomTypedInput, isLastQuestionLocked,
  onSelectBinary, onSaveAnswer, onReveal, isHost,
}) => {
  const activeQ = sessionQuestions[currentWizardIndex];
  const answeredCount = Object.keys(myAnswers).length;
  const totalQ = sessionQuestions.length;
  const allAnswered = answeredCount >= totalQ;
  const readyPlayers = players.filter(p => p.isReady).length;

  return (
    <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -16 }} className="max-w-lg mx-auto space-y-4">
      {/* Progress bar */}
      <div className="flex items-center gap-3">
        <div className="flex-1 bg-slate-200 rounded-full h-2">
          <div className="bg-orange-vibrant h-2 rounded-full transition-all" style={{ width: `${(answeredCount / totalQ) * 100}%` }} />
        </div>
        <span className="text-xs font-bold text-slate-600">{answeredCount}/{totalQ}</span>
      </div>

      {/* Question wizard */}
      {activeQ && !allAnswered && (
        <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm space-y-4">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">{activeQ.category}</span>
            <span className="text-[10px] font-mono text-slate-400">Q{currentWizardIndex + 1} of {totalQ}</span>
          </div>
          <p className="text-base font-bold text-slate-900 leading-snug">{activeQ.text}</p>

          {room.gameMode === 'Binary' ? (
            <div className="grid grid-cols-2 gap-3">
              {(['A', 'B'] as const).map(opt => (
                <button key={opt} onClick={() => onSelectBinary(opt)}
                  className={`p-4 rounded-xl border-2 text-left transition cursor-pointer ${myAnswers[activeQ.id] === opt ? 'bg-orange-vibrant/10 border-orange-vibrant' : 'bg-slate-50 border-slate-200 hover:border-orange-vibrant/40'}`}>
                  <span className={`text-xs font-black block mb-1 ${myAnswers[activeQ.id] === opt ? 'text-orange-vibrant' : 'text-slate-400'}`}>{opt}</span>
                  <span className="text-sm font-bold text-slate-800">{opt === 'A' ? activeQ.optionA : activeQ.optionB}</span>
                </button>
              ))}
            </div>
          ) : (
            <div className="space-y-2">
              <textarea value={customTypedInput} onChange={e => setCustomTypedInput(e.target.value)}
                placeholder="Type your answer…" rows={3}
                className="w-full bg-slate-50 border border-slate-200 rounded-xl px-4 py-3 text-sm focus:outline-none focus:border-orange-vibrant transition resize-none" />
              <button onClick={() => { if (customTypedInput.trim()) onSaveAnswer(customTypedInput.trim()); }}
                disabled={!customTypedInput.trim()}
                className="w-full py-2.5 bg-orange-vibrant hover:bg-orange-600 disabled:opacity-50 text-white rounded-xl text-sm font-bold transition cursor-pointer flex items-center justify-center gap-2">
                <CheckCircle2 className="w-4 h-4" /><span>Submit Answer</span>
              </button>
            </div>
          )}

          {/* Nav arrows */}
          <div className="flex justify-between pt-1">
            <button onClick={() => setCurrentWizardIndex(Math.max(0, currentWizardIndex - 1))} disabled={currentWizardIndex === 0}
              className="text-xs text-slate-400 hover:text-slate-700 disabled:opacity-20 flex items-center gap-1 cursor-pointer">
              <ChevronLeft className="w-3.5 h-3.5" />Back
            </button>
            {myAnswers[activeQ.id] && currentWizardIndex < totalQ - 1 && (
              <button onClick={() => setCurrentWizardIndex(currentWizardIndex + 1)}
                className="text-xs text-orange-vibrant font-bold flex items-center gap-1 cursor-pointer">
                Next<ChevronRight className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>
      )}

      {/* All answered state */}
      {allAnswered && (
        <div className="bg-green-50 border border-green-200 rounded-2xl p-5 text-center space-y-2">
          <CheckCircle2 className="w-8 h-8 text-green-500 mx-auto" />
          <p className="font-bold text-green-800">All answers submitted!</p>
          <p className="text-xs text-green-600">Waiting for others… {readyPlayers}/{players.length} ready</p>
        </div>
      )}

      {/* Players ready tracker */}
      <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm">
        <p className="text-xs font-bold text-slate-500 uppercase tracking-wider mb-3">Team Status</p>
        <div className="grid grid-cols-2 gap-2">
          {players.map(p => (
            <div key={p.id} className="flex items-center gap-2 text-xs">
              <span>{p.avatar}</span>
              <span className="font-medium text-slate-700 truncate">{p.name}</span>
              {p.isReady ? <CheckCircle2 className="w-3.5 h-3.5 text-green-500 flex-shrink-0" /> : <div className="w-3.5 h-3.5 rounded-full border-2 border-slate-200 flex-shrink-0" />}
            </div>
          ))}
        </div>
      </div>

      {/* Host reveal button */}
      {isHost && (
        <button onClick={onReveal}
          className="w-full py-3 bg-slate-900 hover:bg-slate-700 text-white rounded-xl font-bold text-sm transition shadow-md flex items-center justify-center gap-2 cursor-pointer">
          <Zap className="w-4 h-4" /><span>Reveal Opinions ({readyPlayers}/{players.length} ready)</span>
        </button>
      )}
    </motion.div>
  );
};

// ─── ResultsScreen ────────────────────────────────────────────────────────────

interface ResultsScreenProps {
  room: Room; players: Player[];
  sessionQuestions: Question[];
  activeReviewIndex: number;
  activeReviewQuestion?: Question;
  isHost: boolean;
  onNavigate: (d: 'next' | 'prev') => void;
  onDownload: () => void;
  onRestart: () => void;
}

const ResultsScreen: React.FC<ResultsScreenProps> = ({
  room, players, sessionQuestions, activeReviewIndex, activeReviewQuestion,
  isHost, onNavigate, onDownload, onRestart,
}) => {
  if (!activeReviewQuestion) return null;
  const totalQ = sessionQuestions.length;

  return (
    <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -16 }} className="max-w-2xl mx-auto space-y-5">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <p className="text-[10px] font-bold text-orange-vibrant uppercase tracking-wider">Opinion Reveal</p>
          <p className="text-sm font-bold text-slate-700">Question {activeReviewIndex + 1} of {totalQ}</p>
        </div>
        <div className="flex gap-2">
          {room.gameMode === 'Typing' && (
            <button onClick={onDownload} className="flex items-center gap-1.5 text-xs font-bold text-slate-600 bg-white border border-slate-200 px-3 py-1.5 rounded-lg hover:bg-slate-50 transition cursor-pointer">
              <Download className="w-3.5 h-3.5" />Export
            </button>
          )}
          {isHost && (
            <button onClick={onRestart} className="flex items-center gap-1.5 text-xs font-bold text-white bg-slate-800 px-3 py-1.5 rounded-lg hover:bg-slate-700 transition cursor-pointer">
              <RefreshCw className="w-3.5 h-3.5" />New Game
            </button>
          )}
        </div>
      </div>

      {/* Question card */}
      <div className="bg-white rounded-2xl border-2 border-orange-vibrant/20 p-6 shadow-sm">
        <p className="text-[10px] font-bold text-slate-400 uppercase tracking-wider mb-2">{activeReviewQuestion.category}</p>
        <p className="text-lg font-bold text-slate-900 leading-snug mb-5">{activeReviewQuestion.text}</p>

        {room.gameMode === 'Binary' ? (
          // Binary: side-by-side split
          <div className="grid grid-cols-2 gap-4">
            {(['A', 'B'] as const).map(opt => {
              const answered = players.filter(p => p.answers[activeReviewQuestion.id] === opt);
              const pct = players.length > 0 ? Math.round((answered.length / players.length) * 100) : 0;
              return (
                <div key={opt} className="space-y-2">
                  <div className={`p-3 rounded-xl border-2 ${opt === 'A' ? 'bg-blue-50 border-blue-200' : 'bg-purple-50 border-purple-200'}`}>
                    <span className={`text-[10px] font-black ${opt === 'A' ? 'text-blue-500' : 'text-purple-500'}`}>{opt}</span>
                    <p className="text-sm font-bold text-slate-800 mt-0.5">{opt === 'A' ? activeReviewQuestion.optionA : activeReviewQuestion.optionB}</p>
                    <p className="text-xl font-black text-slate-700 mt-2">{pct}%</p>
                  </div>
                  <div className="space-y-1">
                    {answered.map(p => (
                      <div key={p.id} className="flex items-center gap-1.5 text-xs text-slate-600">
                        <span>{p.avatar}</span><span className="font-medium">{p.name}</span>
                      </div>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          // Typing: stacked answers
          <div className="space-y-2">
            {players.filter(p => p.answers[activeReviewQuestion.id]).map((p, i) => (
              <div key={p.id} className="flex gap-3 items-start p-3 bg-slate-50 rounded-xl border border-slate-200">
                <span className="text-lg flex-shrink-0">{p.avatar}</span>
                <div>
                  <p className="text-[10px] font-bold text-slate-500">{p.name}</p>
                  <p className="text-sm text-slate-800 font-medium mt-0.5">{p.answers[activeReviewQuestion.id]}</p>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Navigation — host controls, guests follow */}
      <div className="flex items-center justify-between">
        {isHost ? (
          <>
            <button onClick={() => onNavigate('prev')} disabled={activeReviewIndex === 0}
              className="flex items-center gap-1.5 text-sm font-bold text-slate-600 bg-white border border-slate-200 px-4 py-2 rounded-xl disabled:opacity-30 hover:bg-slate-50 transition cursor-pointer">
              <ArrowLeft className="w-4 h-4" />Prev
            </button>
            <div className="flex gap-1">
              {sessionQuestions.map((_, i) => (
                <div key={i} className={`w-2 h-2 rounded-full transition ${i === activeReviewIndex ? 'bg-orange-vibrant' : 'bg-slate-200'}`} />
              ))}
            </div>
            <button onClick={() => onNavigate('next')} disabled={activeReviewIndex === totalQ - 1}
              className="flex items-center gap-1.5 text-sm font-bold text-white bg-orange-vibrant px-4 py-2 rounded-xl disabled:opacity-30 hover:bg-orange-600 transition cursor-pointer">
              Next<ArrowRight className="w-4 h-4" />
            </button>
          </>
        ) : (
          <p className="text-xs text-slate-400 font-medium mx-auto">The host is controlling the reveal</p>
        )}
      </div>
    </motion.div>
  );
};
