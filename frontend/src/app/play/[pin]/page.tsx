'use client';
import { useEffect, useRef, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { motion, AnimatePresence } from 'framer-motion';
import { useGameStore } from '@/stores/gameStore';
import { usePlayerSocket } from '@/hooks/useSocket';
import { useTimer } from '@/hooks/useTimer';
import Leaderboard from '@/components/game/Leaderboard';
import Podium from '@/components/game/Podium';
import AnswerResult from '@/components/game/AnswerResult';
import clsx from 'clsx';
import { PriorityPlayerView, PriorityIdeasInput } from '@/components/game/Priority';

const OPT_CLASSES = ['opt-0', 'opt-1', 'opt-2', 'opt-3', 'opt-4', 'opt-5'];
const OPT_SHAPES = ['◆', '●', '▲', '■', '★', '♥'];

export default function PlayerGamePage() {
  const { pin } = useParams<{ pin: string }>();
  const router = useRouter();
  const store = useGameStore();
  const [answered, setAnswered] = useState(false);
  const [selectedValue, setSelectedValue] = useState<unknown>(null);
  const [selectedMultiple, setSelectedMultiple] = useState<string[]>([]);
  const selectedMultipleRef = useRef<string[]>([]);
  const ideasRef = useRef<string[]>([]);
  const openTextRef = useRef('');
  const [sliderVal, setSliderVal] = useState(50);
  const [openText, setOpenText] = useState('');
  const [puzzleOrder, setPuzzleOrder] = useState<string[]>([]);
  const [socketError, setSocketError] = useState<string | null>(null);

  const nickname = typeof window !== 'undefined' ? (sessionStorage.getItem('qwest_nickname') || 'Jogador') : 'Jogador';
  const avatar = typeof window !== 'undefined' ? (sessionStorage.getItem('qwest_avatar') || '🦊') : '🦊';

  const { submitAnswer, submitPriorityVote } = usePlayerSocket(pin, nickname, avatar, setSocketError, newPin => router.replace(`/play/${newPin}`));

  const { remaining, pct } = useTimer(
    store.currentQuestion?.timeLimit ?? 30,
    () => {
      if (!answered && store.phase === 'question') {
        if (store.currentQuestion?.question.type === 'PRIORITY') {
          const pending = [...ideasRef.current, openTextRef.current.trim()].filter(Boolean);
          if (pending.length) handleSubmit(pending);
          return;
        }
        const multi = selectedMultipleRef.current;
        handleSubmit(multi.length > 0 ? multi : null);
      }
    },
  );

  useEffect(() => {
    if (store.phase === 'question') {
      setAnswered(false);
      setSelectedValue(null);
      setSelectedMultiple([]);
      selectedMultipleRef.current = [];
      setOpenText('');
      ideasRef.current = [];
      openTextRef.current = '';
      if (store.currentQuestion?.question.options) {
        // shuffle puzzle options so the player has to actually arrange them
        const ids = store.currentQuestion.question.options.map(o => o.id);
        for (let i = ids.length - 1; i > 0; i--) {
          const j = Math.floor(Math.random() * (i + 1));
          [ids[i], ids[j]] = [ids[j], ids[i]];
        }
        setPuzzleOrder(ids);
      }
    }
  }, [store.currentQuestion?.index]);

  const handleSubmit = (value: unknown) => {
    if (answered) return;
    setAnswered(true);
    const finalValue = value ?? selectedValue;
    submitAnswer(finalValue);
  };

  const toggleMultiple = (optId: string) => {
    setSelectedMultiple(prev => {
      const next = prev.includes(optId) ? prev.filter(id => id !== optId) : [...prev, optId];
      selectedMultipleRef.current = next;
      return next;
    });
  };

  const handleChoice = (optId: string) => {
    const q = store.currentQuestion?.question;
    if (!q || answered) return;
    handleSubmit([optId]);
  };

  if (socketError) return (
    <div className="min-h-screen bg-gray-950 flex flex-col items-center justify-center text-white text-center p-6">
      <div className="text-7xl mb-6">🚫</div>
      <h2 className="text-2xl font-black mb-2">
        {socketError === 'Room is full' ? 'Sala cheia!' : 'Erro ao entrar'}
      </h2>
      <p className="text-gray-400 mb-6">
        {({
          'Room is full': 'O número máximo de participantes foi atingido.',
          'Room not found': 'Esta sala não está aberta. Confira o link ou o PIN com o apresentador.',
          'Game already ended': 'Esta partida já terminou.',
        } as Record<string, string>)[socketError] ?? socketError}
      </p>
      <button onClick={() => router.back()} className="btn-primary">Voltar</button>
    </div>
  );

  if (store.phase === 'podium') return <Podium leaderboard={store.leaderboard} me={store.myParticipant} />;

  if (store.phase === 'leaderboard') return (
    <div className="min-h-screen bg-gray-950 flex flex-col items-center justify-center p-6 gap-6">
      <h2 className="text-2xl font-black text-white">Ranking</h2>
      <Leaderboard entries={store.leaderboard} highlightId={store.myParticipant?.id} />
      <p className="text-gray-400 text-sm">Aguardando próxima pergunta…</p>
    </div>
  );

  if (store.phase === 'priority' && store.priority) return (
    <div className="min-h-screen bg-gray-950 text-white flex flex-col">
      <PriorityPlayerView state={store.priority} voted={store.priorityVoted} onVote={submitPriorityVote} />
    </div>
  );

  if (store.phase === 'answer-result' && store.answerResult) {
    return <AnswerResult result={store.answerResult} streak={store.myParticipant?.streak ?? 0} score={store.myParticipant?.score ?? 0} />;
  }

  // Waiting for host to start
  if (store.phase === 'idle' || store.phase === 'waiting') return (
    <div className="min-h-screen bg-gradient-to-br from-brand-900 via-gray-950 to-pink-950 flex flex-col items-center justify-center text-white text-center p-6">
      <div className="text-7xl mb-4">{avatar}</div>
      <h2 className="text-2xl font-bold mb-2">{nickname}</h2>
      <p className="text-gray-300 mb-8">
        {store.joinedLate ? 'Você entrou! A partida já começou: você responde a partir da próxima pergunta.' : 'Aguardando o apresentador iniciar…'}
      </p>
      <div className="w-10 h-10 border-4 border-brand-400 border-t-transparent rounded-full animate-spin" />
    </div>
  );

  if (store.phase === 'question' && store.currentQuestion) {
    const q = store.currentQuestion;
    return (
      <div className="min-h-screen bg-gray-950 text-white flex flex-col">
        {/* Timer bar */}
        <div className="h-2 bg-gray-800">
          <motion.div
            className={clsx('h-full transition-colors', remaining > q.timeLimit * 0.3 ? 'bg-green-500' : 'bg-red-500')}
            initial={{ width: '100%' }}
            animate={{ width: `${pct}%` }}
            transition={{ duration: 1, ease: 'linear' }}
          />
        </div>

        <div className="flex items-center justify-between px-4 py-3 border-b border-white/10 text-sm">
          <span className="text-gray-400">{q.index + 1}/{q.total}</span>
          <span className="font-bold text-xl text-brand-400">{remaining}s</span>
          <span className="text-gray-400">{store.myParticipant?.score ?? 0} pts</span>
        </div>

        <div className="flex-1 flex flex-col p-4 gap-4 max-w-lg mx-auto w-full">
          {/* Question text */}
          <div className="text-center py-4">
            <p className="text-lg md:text-xl font-bold">{q.question.text}</p>
          </div>

          {answered ? (
            <div className="flex-1 flex items-center justify-center">
              <motion.div initial={{ scale: 0 }} animate={{ scale: 1 }} className="text-center">
                <div className="text-6xl mb-4">⏳</div>
                <p className="text-gray-400">Aguardando outros jogadores…</p>
              </motion.div>
            </div>
          ) : (
            <>
              {/* Multiple choice — multi-select + confirm */}
              {q.question.type === 'MULTIPLE_CHOICE' && (
                <div className="flex flex-col gap-3 flex-1">
                  <div className="grid grid-cols-2 gap-3">
                    {q.question.options.map((opt, i) => (
                      <motion.button
                        key={opt.id}
                        whileTap={{ scale: 0.95 }}
                        onClick={() => toggleMultiple(opt.id)}
                        className={clsx(
                          OPT_CLASSES[i],
                          'rounded-2xl p-4 text-white font-bold text-center flex flex-col items-center justify-center gap-2 min-h-[90px] shadow-lg transition-all',
                          selectedMultiple.includes(opt.id) && 'ring-4 ring-white',
                        )}
                      >
                        <span className="text-2xl">{OPT_SHAPES[i]}</span>
                        <span className="text-sm leading-tight">{opt.text}</span>
                      </motion.button>
                    ))}
                  </div>
                  {selectedMultiple.length > 0 && (
                    <button onClick={() => handleSubmit(selectedMultiple)} className="btn-primary py-4 text-lg">
                      Confirmar ({selectedMultiple.length} selecionada{selectedMultiple.length !== 1 ? 's' : ''})
                    </button>
                  )}
                </div>
              )}

              {/* True/False — single click */}
              {q.question.type === 'TRUE_FALSE' && (
                <div className="grid grid-cols-2 gap-3 flex-1">
                  {q.question.options.map((opt, i) => (
                    <motion.button
                      key={opt.id}
                      whileTap={{ scale: 0.95 }}
                      onClick={() => handleChoice(opt.id)}
                      className={clsx(
                        OPT_CLASSES[i],
                        'rounded-2xl p-4 text-white font-bold text-center flex flex-col items-center justify-center gap-2 min-h-[90px] shadow-lg',
                      )}
                    >
                      <span className="text-2xl">{OPT_SHAPES[i]}</span>
                      <span className="text-sm leading-tight">{opt.text}</span>
                    </motion.button>
                  ))}
                </div>
              )}

              {/* Open text — single word poll */}
              {q.question.type === 'OPEN_TEXT' && (
                <div className="flex flex-col gap-3 flex-1">
                  <p className="text-gray-400 text-sm text-center">Digite uma palavra</p>
                  <input
                    value={openText}
                    onChange={e => setOpenText(e.target.value.replace(/\s/g, ''))}
                    placeholder="sua palavra…"
                    className="input-field text-lg text-center"
                    maxLength={40}
                    autoFocus
                  />
                  <button
                    onClick={() => handleSubmit(openText.trim())}
                    disabled={!openText.trim()}
                    className="btn-primary py-4 text-lg disabled:opacity-40"
                  >
                    Confirmar
                  </button>
                </div>
              )}

              {/* Prioridades: até 3 ideias curtas */}
              {q.question.type === 'PRIORITY' && (
                <PriorityIdeasInput
                  onChange={(ideas, draft) => { ideasRef.current = ideas; openTextRef.current = draft; }}
                  onSubmit={handleSubmit}
                />
              )}

              {/* Slider */}
              {q.question.type === 'SLIDER' && (
                <div className="flex flex-col gap-4 flex-1 justify-center">
                  <div className="text-center text-4xl font-black text-brand-400">{sliderVal}</div>
                  <input
                    type="range" min={0} max={100} value={sliderVal}
                    onChange={e => setSliderVal(Number(e.target.value))}
                    className="w-full accent-brand-500"
                  />
                  <button onClick={() => handleSubmit(sliderVal)} className="btn-primary py-4 text-lg">
                    Confirmar: {sliderVal}
                  </button>
                </div>
              )}

              {/* Puzzle */}
              {q.question.type === 'PUZZLE' && (
                <div className="flex flex-col gap-2 flex-1">
                  <p className="text-gray-400 text-sm text-center mb-2">Arranje na ordem correta</p>
                  {puzzleOrder.map((id, i) => {
                    const opt = q.question.options.find(o => o.id === id);
                    return (
                      <div key={id} className="flex items-center gap-2">
                        <span className="text-gray-500 w-6 text-center">{i + 1}.</span>
                        <div className="flex-1 bg-gray-800 rounded-xl px-4 py-3 font-medium">{opt?.text}</div>
                        <div className="flex flex-col gap-1">
                          <button disabled={i === 0} onClick={() => setPuzzleOrder(o => { const a = [...o]; [a[i-1], a[i]] = [a[i], a[i-1]]; return a; })} className="text-gray-500 hover:text-white disabled:opacity-30">▲</button>
                          <button disabled={i === puzzleOrder.length - 1} onClick={() => setPuzzleOrder(o => { const a = [...o]; [a[i], a[i+1]] = [a[i+1], a[i]]; return a; })} className="text-gray-500 hover:text-white disabled:opacity-30">▼</button>
                        </div>
                      </div>
                    );
                  })}
                  <button onClick={() => handleSubmit(puzzleOrder)} className="btn-primary py-4 text-lg mt-4">
                    Confirmar ordem
                  </button>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    );
  }

  return null;
}
