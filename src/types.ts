/**
 * Schema types representing Firebase collections and application state.
 */

export interface Question {
  id: number;
  text: string;
  optionA: string;
  optionB: string;
  category: string;
}

export type RoomStatus = 'Lobby' | 'Input' | 'Playing' | 'Finished';
export type GameMode = 'Binary' | 'Typing';

export interface Room {
  id: string;
  hostId: string;
  status: RoomStatus;
  gameMode: GameMode;        // 'Binary' for A/B choices, 'Typing' for custom free-form answers
  currentQuestionId: number; // 1-based index (1 to 17)
  targetPlayerId: string;    // ID of the player whose answers are being guessed this round
  timeRemaining: number;     // countdown timer
  questions?: Question[];    // Configured questions list synced to everyone
}

export interface Player {
  id: string;
  roomId: string;
  name: string;
  totalScore: number;
  answers: Record<number, string>; // maps Question ID -> Chosen Option (e.g. "A" or "B")
  // For rounds where we guess other players' answers:
  // maps Question ID -> Target Player ID -> Guessed Option ("A" or "B")
  guesses: Record<number, Record<string, string>>;
  isHost: boolean;
  isBot: boolean;
  avatar: string;
  isReady: boolean;
}

export interface GameState {
  currentQuestionId: number;
  targetPlayerId: string;
  timeRemaining: number;
}

export interface ScoreBreakdown {
  questionId: number;
  questionText: string;
  targetAnswer: string;
  playerGuess: string;
  pointsAwarded: number;
  isMatch: boolean;
}
