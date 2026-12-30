'use client';
import { useEffect } from 'react';
import { connectSocket, disconnectSocket, getSocket } from '@/lib/socket';
import { useGameStore } from '@/stores/gameStore';

export const REPLAY_KEY = 'qwest_replay_from';

const FATAL_PLAYER_ERRORS = new Set(['Room not found', 'Room is full', 'Game already ended', 'Game already started']);

export function useHostSocket(pin: string, maxParticipants = 0) {
  const store = useGameStore();
  const socket = connectSocket();

  useEffect(() => {
    store.reset();
    // "Jogar novamente": once the new room exists, bring the previous game's players along
    socket.once('host:joined', () => {
      const from = sessionStorage.getItem(REPLAY_KEY);
      sessionStorage.removeItem(REPLAY_KEY);
      if (from && from !== pin) socket.emit('host:replay', { pin: from, newPin: pin });
    });
    // entra (e volta a entrar) na sala a cada conexão: se a internet do apresentador piscar, a sessão continua
    const join = () => socket.emit('host:join', { pin, maxParticipants });
    socket.on('connect', join);
    if (socket.connected) join();

    socket.on('game:question', (data) => store.setQuestion(data));
    socket.on('game:leaderboard', ({ leaderboard }) => store.setLeaderboard(leaderboard));
    socket.on('game:end', ({ leaderboard }) => { store.setLeaderboard(leaderboard); store.setPhase('podium'); });
    socket.on('host:answer_count', ({ count, total }) => store.setAnswerCount(count, total));
    socket.on('room:player_joined', ({ participant, total }) => {
      store.setTotalParticipants(total);
      if (participant) store.addLobbyPlayer(participant);
    });
    socket.on('host:joined', ({ session }) => {
      const list = (session?.participants ?? []).map((p: any) => ({ id: p.id, nickname: p.nickname, avatar: p.avatar }));
      store.setLobbyPlayers(list);
      store.setTotalParticipants(list.length);
    });
    socket.on('room:vote_update', (d) => { if (d?.wordFrequency) store.setWordFrequency(d.wordFrequency); });
    socket.on('priority:state', (p) => store.setPriority(p));
    socket.on('priority:voters', ({ voters }) => store.setPriorityVoters(voters));

    return () => {
      socket.off('connect', join);
      socket.off('room:vote_update');
      socket.off('priority:state');
      socket.off('priority:voters');
      socket.off('game:question');
      socket.off('game:leaderboard');
      socket.off('game:end');
      socket.off('host:answer_count');
      socket.off('room:player_joined');
      socket.off('host:joined');
    };
  }, [pin]);

  const startQuiz = () => socket.emit('host:start', { pin });
  const nextQuestion = () => socket.emit('host:next', { pin });
  const endQuiz = () => socket.emit('host:end', { pin });
  const priorityHold = () => socket.emit('host:priority_hold', { pin });
  const priorityOpen = (clusters?: unknown) => socket.emit('host:priority_open', { pin, clusters });
  const priorityClose = () => socket.emit('host:priority_close', { pin });

  return { startQuiz, nextQuestion, endQuiz, priorityHold, priorityOpen, priorityClose };
}

export function usePlayerSocket(
  pin: string,
  nickname: string,
  avatar: string,
  onError?: (msg: string) => void,
  onReplay?: (newPin: string) => void,
) {
  const store = useGameStore();
  const socket = connectSocket();

  useEffect(() => {
    store.reset();
    // Join on every connection, not once: a join sent while the socket reconnects is lost and the
    // player would wait forever without showing up for the presenter. After the first join, the
    // stored participant id makes the server reattach the same player instead of creating another.
    const pidKey = `qwest_pid_${pin}`;
    const join = () => {
      if (socket.recovered) return; // socket.io restored the session and its rooms by itself
      socket.emit('player:join', { pin, nickname, avatar, participantId: sessionStorage.getItem(pidKey) || undefined });
    };
    socket.on('connect', join);
    if (socket.connected) join();

    socket.on('player:joined', ({ participant, late }) => {
      sessionStorage.setItem(pidKey, participant.id);
      store.setMyParticipant(participant);
      store.setJoinedLate(!!late);
    });
    socket.on('game:start', () => store.setPhase('waiting'));
    socket.on('game:question', (data) => store.setQuestion(data));
    socket.on('player:answer_result', (r) => store.setAnswerResult(r));
    socket.on('game:leaderboard', ({ leaderboard }) => store.setLeaderboard(leaderboard));
    socket.on('game:end', ({ leaderboard }) => { store.setLeaderboard(leaderboard); store.setPhase('podium'); });
    // Only errors that end the player's game take over the screen. Answer-time errors (the timer ran
    // out a moment after the server closed the question, a double tap) used to show "Erro ao entrar"
    // and kick the player out mid-game; now the player simply waits for the next question.
    socket.on('error', ({ msg }: { msg: string }) => {
      if (FATAL_PLAYER_ERRORS.has(msg)) onError?.(msg);
      else console.warn('[qwest]', msg);
    });
    socket.on('session:deleted', () => onError?.('Esta sessão foi excluída pelo host.'));
    socket.on('game:replay', ({ pin: newPin }: { pin: string }) => onReplay?.(newPin));
    socket.on('priority:state', (p) => store.setPriority(p));
    socket.on('priority:voted', ({ ids }) => store.setPriorityVoted(ids));

    return () => {
      socket.off('connect', join);
      ['player:joined', 'game:start', 'game:question', 'player:answer_result', 'game:leaderboard', 'game:end', 'error', 'session:deleted', 'game:replay', 'priority:state', 'priority:voted']
        .forEach(e => socket.off(e));
    };
  }, [pin]);

  const submitAnswer = (value: unknown) => socket.emit('player:answer', { value });
  const submitPriorityVote = (ids: string[]) => socket.emit('player:priority_vote', { ids });

  return { submitAnswer, submitPriorityVote };
}
