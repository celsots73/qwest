'use client';
import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { motion, AnimatePresence } from 'framer-motion';
import toast from 'react-hot-toast';
import { ArrowRight, Loader2 } from 'lucide-react';
import { sessionApi } from '@/lib/api';

const AVATARS = ['🦊', '🐼', '🦋', '🐯', '🦄', '🐸', '🦁', '🐙', '🦉', '🐨', '🦖', '🐬'];

export default function PlayPage() {
  const router = useRouter();
  const [step, setStep] = useState<'pin' | 'avatar' | 'waiting'>('pin');
  const [quizTitle, setQuizTitle] = useState('');
  const [waitState, setWaitState] = useState<'loading' | 'not_started' | 'started'>('loading');
  const pollRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pollingRef = useRef(false);
  const [pin, setPin] = useState('');
  const [nickname, setNickname] = useState('');
  const [avatar, setAvatar] = useState(AVATARS[0]);
  const [isLoading, setIsLoading] = useState(false);

  const checkPin = async (value: string = pin) => {
    if (value.length !== 6) return toast.error('PIN deve ter 6 dígitos');
    setIsLoading(true);
    try {
      await sessionApi.byPin(value);
      setStep('avatar');
    } catch {
      toast.error('PIN inválido ou sessão não encontrada');
    } finally {
      setIsLoading(false);
    }
  };

  // Fixed link /play?quiz=<id>: the student fills in name and avatar right away, while we look for
  // the presenter's room in the background. Once they are ready and a room is open, they go straight in.
  const readyRef = useRef(false); // name and avatar done, waiting for the room
  const pollQuiz = async (quizId: string) => {
    if (!pollingRef.current) return;
    try {
      const r = await sessionApi.currentForQuiz(quizId);
      setQuizTitle(r.quiz.title);
      if (r.state === 'open' && r.pin) {
        setPin(r.pin); // keeps following the newest room until the student enters
        if (readyRef.current) {
          stopPolling();
          router.push(`/play/${r.pin}`);
          return;
        }
      } else {
        setPin('');
      }
      setWaitState('not_started');
    } catch (e: any) {
      if (e?.response?.status === 404) {
        toast.error('Link de quiz inválido. Digite o PIN.');
        setStep('pin');
        return;
      }
      setWaitState(prev => (prev === 'loading' ? 'not_started' : prev));
    }
    if (!pollingRef.current) return;
    pollRef.current = setTimeout(() => pollQuiz(quizId), 3000);
  };

  const stopPolling = () => {
    pollingRef.current = false;
    if (pollRef.current) clearTimeout(pollRef.current);
    pollRef.current = null;
  };

  // Declared before the mount effect so its first run cannot cancel the polling that one starts
  useEffect(() => {
    if (step === 'pin') { stopPolling(); readyRef.current = false; }
  }, [step]);

  // Prefill from ?pin=123456 (QR code on the presenter's slide) and skip straight to the avatar step
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const fromUrl = (params.get('pin') || '').replace(/\D/g, '').slice(0, 6);
    const quizId = (params.get('quiz') || '').trim();
    if (fromUrl.length === 6) {
      setPin(fromUrl);
      checkPin(fromUrl);
    } else if (quizId) {
      setStep('avatar');
      pollingRef.current = true;
      pollQuiz(quizId);
    }
    return stopPolling;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const enterGame = () => {
    if (!nickname.trim()) return toast.error('Escolha um apelido');
    sessionStorage.setItem('qwest_nickname', nickname);
    sessionStorage.setItem('qwest_avatar', avatar);
    if (pollingRef.current && !pin) {
      // Room not open yet: wait here and enter by ourselves when the presenter opens it
      readyRef.current = true;
      setStep('waiting');
      return;
    }
    stopPolling();
    router.push(`/play/${pin}`);
  };

  return (
    <div className="min-h-screen bg-gray-950 flex flex-col items-center justify-center p-6 text-white">
      {/* subtle brand glow */}
      <div className="fixed inset-0 pointer-events-none" style={{ background: 'radial-gradient(ellipse 60% 40% at 50% 0%, rgba(102,87,255,0.12) 0%, transparent 70%)' }} />

      <div className="relative w-full max-w-sm">
        <div className="text-center mb-10">
          <span className="font-display font-black text-3xl text-brand-400 tracking-tight block mb-1">Qwest</span>
          <p className="text-gray-500 text-sm">Entre na partida ao vivo</p>
        </div>

        <AnimatePresence mode="wait">
          {step === 'waiting' && (
            <motion.div
              key="waiting"
              initial={{ opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -16 }}
              className="space-y-6 text-center"
            >
              <div className="card space-y-3">
                {quizTitle && <p className="font-display font-bold text-lg leading-snug">{quizTitle}</p>}
                <Loader2 className="w-6 h-6 animate-spin text-brand-400 mx-auto" />
                <p className="text-gray-400 text-sm">
                  {waitState === 'loading'
                    ? 'Procurando o quiz…'
                    : `Pronto, ${nickname || 'você'}! A sala ainda não abriu. Fique nesta tela: você entra sozinho quando o professor abrir.`}
                </p>
              </div>
              <button onClick={() => setStep('pin')} className="btn-ghost w-full py-3 text-sm">
                Tenho um PIN
              </button>
            </motion.div>
          )}

          {step === 'pin' && (
            <motion.div
              key="pin"
              initial={{ opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -16 }}
              className="space-y-4"
            >
              <input
                value={pin}
                onChange={e => setPin(e.target.value.replace(/\D/g, '').slice(0, 6))}
                onKeyDown={e => e.key === 'Enter' && checkPin()}
                placeholder="000000"
                inputMode="numeric"
                className="input-field text-center text-3xl font-display font-black tracking-[0.4em] h-16"
                autoFocus
              />
              <p className="text-center text-xs text-gray-600">Digite o PIN de 6 dígitos do quiz</p>
              <button onClick={() => checkPin()} disabled={isLoading || pin.length !== 6} className="btn-primary w-full py-4 text-base inline-flex items-center justify-center gap-2">
                {isLoading ? 'Verificando…' : (<>Continuar <ArrowRight className="w-4 h-4" /></>)}
              </button>
            </motion.div>
          )}

          {step === 'avatar' && (
            <motion.div
              key="avatar"
              initial={{ opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -16 }}
              className="space-y-6"
            >
              {quizTitle && <p className="text-center font-display font-bold text-lg leading-snug">{quizTitle}</p>}
              <div className="card">
                <p className="text-xs font-semibold text-gray-500 uppercase tracking-wider mb-3">Escolha seu avatar</p>
                <div className="grid grid-cols-6 gap-2">
                  {AVATARS.map(a => (
                    <button
                      key={a}
                      onClick={() => setAvatar(a)}
                      className={`text-2xl rounded-xl p-2 transition-all duration-150 ${
                        a === avatar
                          ? 'scale-110 ring-2 ring-brand-500 bg-brand-950'
                          : 'bg-gray-800 hover:bg-gray-700'
                      }`}
                    >
                      {a}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <p className="text-xs font-semibold text-gray-500 uppercase tracking-wider mb-2">Seu apelido</p>
                <input
                  value={nickname}
                  onChange={e => setNickname(e.target.value.slice(0, 20))}
                  onKeyDown={e => e.key === 'Enter' && enterGame()}
                  placeholder="Como quer ser chamado?"
                  className="input-field text-center text-lg font-display font-bold"
                  autoFocus
                />
              </div>

              <button onClick={enterGame} disabled={!nickname.trim()} className="btn-primary w-full py-4 text-base inline-flex items-center justify-center gap-2">
                <span>{avatar}</span> Entrar no jogo!
              </button>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
}
