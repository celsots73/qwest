'use client';
import { useParams, useRouter, useSearchParams } from 'next/navigation';
import { useGameStore } from '@/stores/gameStore';
import { useHostSocket, REPLAY_KEY } from '@/hooks/useSocket';
import { useTimer } from '@/hooks/useTimer';
import { motion, AnimatePresence } from 'framer-motion';
import { Users, ChevronRight, StopCircle, QrCode } from 'lucide-react';
import Leaderboard from '@/components/game/Leaderboard';
import Podium from '@/components/game/Podium';
import { useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import { sessionApi } from '@/lib/api';
import Link from 'next/link';
import { connectSocket } from '@/lib/socket';
import { WordCloud, PriorityHostView } from '@/components/game/Priority';

// Link direto do apresentador: /quiz/<id>/present sem PIN abre uma sala nova e segue para o lobby
function OpenRoom({ quizId }: { quizId: string }) {
  const router = useRouter();
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (!localStorage.getItem('qwest_token')) {
      router.replace(`/login?next=${encodeURIComponent(`/quiz/${quizId}/present`)}`);
      return;
    }
    let done = false;
    sessionApi.create(quizId)
      .then(session => { if (!done) router.replace(`/quiz/${quizId}/present?session=${session.id}&pin=${session.pin}&max=0`); })
      .catch(() => setFailed(true));
    return () => { done = true; };
  }, [quizId]);
  return (
    <div className="min-h-screen bg-gray-950 flex flex-col items-center justify-center gap-4 text-white p-6 text-center">
      {failed ? (
        <>
          <p className="text-gray-300">Não foi possível abrir a sala deste quiz.</p>
          <Link href="/dashboard" className="btn-primary">Ir para o painel</Link>
        </>
      ) : (
        <p className="text-gray-300">Abrindo a sala do quiz…</p>
      )}
    </div>
  );
}

export default function PresentRoute() {
  const sp = useSearchParams();
  const { id } = useParams<{ id: string }>();
  if (!sp.get('pin')) return <OpenRoom quizId={id} />;
  return <PresentPage />;
}

function PresentPage() {
  const sp = useSearchParams();
  const pin = sp.get('pin') || '';
  const maxParticipants = Number(sp.get('max') || '0');
  const store = useGameStore();
  const { id: quizId } = useParams<{ id: string }>();
  const router = useRouter();
  const { startQuiz, nextQuestion, endQuiz, priorityHold, priorityOpen, priorityClose } = useHostSocket(pin, maxParticipants);
  const [replaying, setReplaying] = useState(false);

  // New session of the same quiz; players of this game are moved along automatically
  const handleReplay = async () => {
    setReplaying(true);
    try {
      const session = await sessionApi.create(quizId);
      sessionStorage.setItem(REPLAY_KEY, pin);
      router.replace(`/quiz/${quizId}/present?session=${session.id}&pin=${session.pin}&max=${maxParticipants}`);
    } catch {
      toast.error('Não foi possível criar a nova partida');
    } finally {
      setReplaying(false);
    }
  };

  const { remaining, pct } = useTimer(
    store.currentQuestion?.timeLimit ?? 30,
    () => {},
  );

  if (store.phase === 'podium') return <Podium leaderboard={store.leaderboard} isHost onReplay={handleReplay} replaying={replaying} />;
  if (store.phase === 'leaderboard') return (
    <div className="min-h-screen bg-gray-950 flex flex-col items-center justify-center p-6 gap-8">
      <h2 className="text-3xl font-black text-white">Ranking</h2>
      <Leaderboard entries={store.leaderboard} />
      <button onClick={nextQuestion} className="btn-primary flex items-center gap-2 text-lg px-10">
        Próxima <ChevronRight className="w-5 h-5" />
      </button>
    </div>
  );

  // Waiting lobby
  if (store.phase === 'idle' || store.phase === 'waiting') return (
    <div className="min-h-screen bg-gradient-to-br from-brand-900 via-gray-950 to-pink-950 flex flex-col items-center justify-center text-white text-center p-6">
      <div className="text-7xl font-black tracking-widest mb-4 text-white drop-shadow-xl">{pin}</div>
      <p className="text-gray-300 mb-2 text-lg">Compartilhe este PIN com os participantes</p>
      <p className="text-gray-500 mb-8 text-sm break-all">ou acesse: <strong>mentorderesultados.facilities-insight.com.br/quiz</strong></p>

      <p className="inline-flex items-center gap-2 text-emerald-300 text-sm font-semibold mb-4">
        <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
        Sala aberta · aguardando participantes. A partida só começa quando você clicar em Iniciar.
      </p>

      <div className="flex items-center gap-3 bg-white/10 rounded-2xl px-6 py-3 mb-4">
        <Users className="w-5 h-5 text-brand-400" />
        <span className="font-semibold">{store.totalParticipants} participante{store.totalParticipants !== 1 ? 's' : ''}</span>
      </div>

      {store.lobbyPlayers.length > 0 && (
        <div className="flex flex-wrap justify-center gap-2 max-w-2xl mb-8">
          {store.lobbyPlayers.map(p => (
            <span key={p.id} className="bg-white/10 rounded-full px-3 py-1 text-sm">{p.avatar} {p.nickname}</span>
          ))}
        </div>
      )}
      {store.lobbyPlayers.length === 0 && <div className="mb-8" />}

      <button
        onClick={() => {
          if (store.totalParticipants === 0 && !window.confirm('Ninguém entrou ainda. Iniciar mesmo assim? Quem entrar depois responde a partir da pergunta em andamento.')) return;
          startQuiz();
        }}
        className="btn-primary text-xl px-12 py-5"
      >
        🚀 Iniciar Quiz
      </button>

      <Link
        href={`/live/${pin}`}
        target="_blank"
        className="mt-6 text-gray-400 hover:text-white text-sm underline underline-offset-2 transition-colors"
      >
        📺 Abrir dashboard ao vivo (para projetor)
      </Link>
    </div>
  );

  // Prioridades: temas, votação e ranking
  if (store.phase === 'priority' && store.priority) return (
    <div className="min-h-screen bg-gray-950 text-white flex flex-col">
      <div className="flex items-center justify-between px-6 py-4 border-b border-white/10 text-sm text-gray-400">
        <span>🎯 Prioridades · {store.currentQuestion?.question.text}</span>
        <Link href={`/live/${pin}`} target="_blank" className="hover:text-brand-400 text-xs">📺 Ao vivo</Link>
      </div>
      <div className="flex-1 flex flex-col items-center justify-center p-6 md:p-10">
        <PriorityHostView
          state={store.priority}
          voters={store.priorityVoters ?? undefined}
          onHold={priorityHold}
          onOpen={priorityOpen}
          onClose={priorityClose}
          onNext={nextQuestion}
        />
      </div>
      <div className="flex justify-start px-6 py-4 border-t border-white/10">
        <button onClick={() => endQuiz()} className="flex items-center gap-2 text-gray-500 hover:text-red-400 transition-colors text-sm">
          <StopCircle className="w-4 h-4" /> Encerrar
        </button>
      </div>
    </div>
  );

  // Active question
  if (store.phase === 'question' && store.currentQuestion) {
    const q = store.currentQuestion;
    const isPriority = q.question.type === 'PRIORITY';
    return (
      <div className="min-h-screen bg-gray-950 text-white flex flex-col">
        {/* Progress bar */}
        <div className="h-2 bg-gray-800 w-full">
          <motion.div
            className={`h-full ${remaining > q.timeLimit * 0.3 ? 'bg-green-500' : 'bg-red-500'} transition-colors`}
            initial={{ width: '100%' }}
            animate={{ width: `${pct}%` }}
            transition={{ duration: 1, ease: 'linear' }}
          />
        </div>

        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-white/10">
          <span className="text-gray-400 text-sm">Pergunta {q.index + 1}/{q.total}</span>
          <div className="text-4xl font-black text-brand-400">{remaining}s</div>
          <div className="flex items-center gap-2 text-gray-400 text-sm">
            <Users className="w-4 h-4" />
            {store.answerCount}/{store.totalParticipants}
          </div>
        </div>

        {/* Question */}
        <div className="flex-1 flex flex-col items-center justify-center p-8">
          <h2 className="text-3xl md:text-4xl font-black text-center max-w-3xl mb-12">
            {q.question.text}
          </h2>

          {isPriority ? (
            <div className="w-full">
              <p className="text-center text-gray-400 mb-2">Envie até 3 ideias curtas pelo celular</p>
              <WordCloud freq={store.wordFrequency} big />
            </div>
          ) : (
          /* Options grid */
          <div className="grid grid-cols-2 gap-4 w-full max-w-3xl">
            {q.question.options.map((opt, i) => (
              <div key={opt.id} className={`opt-${i} rounded-2xl p-5 text-center font-bold text-lg text-white shadow-lg`}>
                {opt.text}
              </div>
            ))}
          </div>
          )}
        </div>

        {/* Controls */}
        <div className="flex justify-between items-center px-6 py-4 border-t border-white/10">
          <button onClick={() => endQuiz()} className="flex items-center gap-2 text-gray-500 hover:text-red-400 transition-colors text-sm">
            <StopCircle className="w-4 h-4" /> Encerrar
          </button>
          <Link href={`/live/${pin}`} target="_blank" className="text-gray-500 hover:text-brand-400 text-xs transition-colors">
            📺 Ao vivo
          </Link>
          <button onClick={nextQuestion} className="btn-primary flex items-center gap-2">
            {isPriority ? 'Fechar e agrupar ideias' : 'Avançar'} <ChevronRight className="w-4 h-4" />
          </button>
        </div>
      </div>
    );
  }

  return null;
}
