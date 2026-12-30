import { create } from 'zustand';
import { GameQuestion, AnswerResult, Participant, PriorityState } from '@/types';

type GamePhase = 'idle' | 'waiting' | 'question' | 'answer-result' | 'priority' | 'leaderboard' | 'podium';

interface GameState {
  phase: GamePhase;
  currentQuestion: GameQuestion | null;
  answerResult: AnswerResult | null;
  leaderboard: Participant[];
  myParticipant: Participant | null;
  totalParticipants: number;
  answerCount: number; // for host
  wordFrequency: Record<string, number>;
  priority: PriorityState | null;
  priorityVoted: string[] | null;
  priorityVoters: number | null;
  joinedLate: boolean; // player entered after the presenter started
  lobbyPlayers: { id: string; nickname: string; avatar: string }[]; // host: who is in the room

  setPhase: (p: GamePhase) => void;
  setQuestion: (q: GameQuestion) => void;
  setAnswerResult: (r: AnswerResult) => void;
  setLeaderboard: (l: Participant[]) => void;
  setMyParticipant: (p: Participant) => void;
  setTotalParticipants: (n: number) => void;
  setAnswerCount: (n: number, total: number) => void;
  setWordFrequency: (f: Record<string, number>) => void;
  setPriority: (p: PriorityState) => void;
  setPriorityVoted: (ids: string[]) => void;
  setPriorityVoters: (n: number) => void;
  setJoinedLate: (v: boolean) => void;
  setLobbyPlayers: (l: { id: string; nickname: string; avatar: string }[]) => void;
  addLobbyPlayer: (p: { id: string; nickname: string; avatar: string }) => void;
  reset: () => void;
}

export const useGameStore = create<GameState>((set) => ({
  phase: 'idle',
  currentQuestion: null,
  answerResult: null,
  leaderboard: [],
  myParticipant: null,
  totalParticipants: 0,
  answerCount: 0,
  wordFrequency: {},
  priority: null,
  priorityVoted: null,
  priorityVoters: null,
  joinedLate: false,
  lobbyPlayers: [],

  setPhase: (phase) => set({ phase }),
  setQuestion: (q) => set({ currentQuestion: q, phase: 'question', answerResult: null, wordFrequency: {}, priority: null, priorityVoted: null, priorityVoters: null }),
  setAnswerResult: (r) => set({ answerResult: r, phase: 'answer-result' }),
  setLeaderboard: (l) => set({ leaderboard: l, phase: 'leaderboard' }),
  setMyParticipant: (p) => set({ myParticipant: p }),
  setTotalParticipants: (n) => set({ totalParticipants: n }),
  setAnswerCount: (n, total) => set({ answerCount: n, totalParticipants: total }),
  setWordFrequency: (wordFrequency) => set({ wordFrequency }),
  setPriority: (p) => set(s => ({
    priority: p,
    phase: 'priority',
    priorityVoters: p.voters,
    priorityVoted: s.priority?.questionId === p.questionId ? s.priorityVoted : null,
  })),
  setPriorityVoted: (ids) => set({ priorityVoted: ids }),
  setPriorityVoters: (n) => set({ priorityVoters: n }),
  setJoinedLate: (joinedLate) => set({ joinedLate }),
  setLobbyPlayers: (lobbyPlayers) => set({ lobbyPlayers }),
  addLobbyPlayer: (p) => set(s => (s.lobbyPlayers.some(x => x.id === p.id) ? {} : { lobbyPlayers: [...s.lobbyPlayers, p] })),
  reset: () => set({ phase: 'idle', currentQuestion: null, answerResult: null, leaderboard: [], myParticipant: null, answerCount: 0, wordFrequency: {}, priority: null, priorityVoted: null, priorityVoters: null, joinedLate: false, lobbyPlayers: [] }),
}));
