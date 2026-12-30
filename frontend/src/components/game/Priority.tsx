'use client';
// Prioridades: nuvem de ideias -> temas agrupados -> votação (até 3) -> ranking.
import { useEffect, useMemo, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Sparkles, Pause, Play, Trash2, Merge, Vote, Trophy, Clock } from 'lucide-react';
import clsx from 'clsx';
import { PriorityState, PriorityCluster } from '@/types';

const CLOUD_COLORS = ['#9333ea', '#ec4899', '#06b6d4', '#10b981', '#f59e0b', '#ef4444', '#8b5cf6', '#14b8a6', '#f97316'];
const BAR_COLORS = ['#f59e0b', '#a855f7', '#06b6d4', '#10b981', '#ec4899', '#3b82f6', '#ef4444', '#14b8a6', '#f97316', '#8b5cf6'];

export function WordCloud({ freq, big = false }: { freq: Record<string, number>; big?: boolean }) {
  const entries = Object.entries(freq).sort((a, b) => b[1] - a[1]).slice(0, 50);
  if (!entries.length) return <p className="text-gray-500 text-center text-xl">Aguardando ideias…</p>;
  const max = entries[0][1];
  const shrink = entries.length > 30 ? 0.6 : entries.length > 15 ? 0.8 : 1; // muitas ideias: letras menores
  return (
    <div className="flex flex-wrap gap-x-6 gap-y-4 justify-center items-center py-4 max-w-4xl mx-auto">
      {entries.map(([word, count], i) => {
        const ratio = max > 1 ? count / max : Math.max(0.25, 1 - word.length / 24);
        const size = ((big ? 1.1 : 0.9) + ratio * (big ? 2.4 : 2)) * shrink;
        const rotate = ((word.charCodeAt(0) % 5) - 2) * 1.5;
        return (
          <motion.span
            key={word}
            initial={{ opacity: 0, scale: 0.4 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ type: 'spring', bounce: 0.4 }}
            title={`${count}×`}
            style={{ fontSize: `${size}rem`, color: CLOUD_COLORS[i % CLOUD_COLORS.length], rotate }}
            className="font-black leading-tight inline-block"
          >
            {word}
          </motion.span>
        );
      })}
    </div>
  );
}

/** Contagem regressiva a partir de "faltam X ms" enviado pelo servidor. */
export function useCountdown(ms: number | null | undefined, key: unknown) {
  const [end, setEnd] = useState<number | null>(null);
  const [now, setNow] = useState(Date.now());
  useEffect(() => { setEnd(ms == null ? null : Date.now() + ms); }, [ms, key]);
  useEffect(() => {
    if (end == null) return;
    const t = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(t);
  }, [end]);
  return end == null ? null : Math.max(0, Math.ceil((end - now) / 1000));
}

function MethodTag({ state }: { state: PriorityState }) {
  if (state.method === 'ia') return <span className="text-xs text-brand-300 flex items-center gap-1"><Sparkles className="w-3.5 h-3.5" /> Agrupado por IA, por sentido</span>;
  const why = state.note === 'ia_falhou' ? ' (a IA não respondeu a tempo)' : state.note === 'limite' ? ' (limite de uso da IA atingido)' : '';
  return <span className="text-xs text-gray-400">Agrupamento simples, por palavras em comum{why}</span>;
}

function Members({ members, max = 4 }: { members: string[]; max?: number }) {
  if (!members.length) return null;
  const shown = members.slice(0, max);
  return (
    <p className="text-xs text-gray-400 leading-snug mt-1">
      {shown.map(m => `“${m}”`).join(' · ')}{members.length > max ? ` · +${members.length - max}` : ''}
    </p>
  );
}

export function PriorityRanking({ clusters, maxVotes }: { clusters: PriorityCluster[]; maxVotes?: number }) {
  const top = Math.max(1, ...clusters.map(c => c.votes ?? 0));
  const medals = ['🥇', '🥈', '🥉'];
  return (
    <div className="w-full space-y-3">
      {clusters.map((c, i) => (
        <motion.div key={c.id} initial={{ opacity: 0, x: -40 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: i * 0.12 }}>
          <div className="flex items-baseline justify-between mb-1 gap-3">
            <span className={clsx('font-black', i < 3 ? 'text-xl md:text-2xl' : 'text-lg text-gray-300')}>
              <span className="mr-2">{medals[i] ?? `${i + 1}º`}</span>{c.label}
            </span>
            <span className="text-gray-300 font-bold whitespace-nowrap">{c.votes ?? 0} voto{(c.votes ?? 0) !== 1 ? 's' : ''}</span>
          </div>
          <div className="h-4 md:h-5 bg-gray-800 rounded-full overflow-hidden">
            <motion.div
              className="h-full rounded-full"
              style={{ backgroundColor: BAR_COLORS[i % BAR_COLORS.length] }}
              initial={{ width: 0 }}
              animate={{ width: `${((c.votes ?? 0) / top) * 100}%` }}
              transition={{ duration: 0.8, delay: 0.2 + i * 0.12 }}
            />
          </div>
          <Members members={c.members} max={2} />
        </motion.div>
      ))}
      {maxVotes ? <p className="text-xs text-gray-500 text-right">Cada pessoa escolheu até {maxVotes} temas</p> : null}
    </div>
  );
}

// ── Tela do apresentador (e do projetor, sem os controles) ──────────────────

interface HostProps {
  state: PriorityState;
  voters?: number;
  onHold?: () => void;
  onOpen?: (clusters?: PriorityCluster[]) => void;
  onClose?: () => void;
  onNext?: () => void;
}

export function PriorityHostView({ state, voters, onHold, onOpen, onClose, onNext }: HostProps) {
  const controls = !!onOpen;
  const reviewLeft = useCountdown(state.reviewMs, state.stage + (state.reviewMs ?? ''));
  const voteLeft = useCountdown(state.voteMs, state.stage);
  const [draft, setDraft] = useState<PriorityCluster[]>(state.clusters);
  const [edited, setEdited] = useState(false);
  useEffect(() => { if (state.stage === 'review') { setDraft(state.clusters); setEdited(false); } }, [state.stage, state.clusters]);

  const touch = () => { if (!edited) { setEdited(true); if (state.reviewMs != null) onHold?.(); } };
  const rename = (id: string, label: string) => { touch(); setDraft(d => d.map(c => (c.id === id ? { ...c, label } : c))); };
  const remove = (id: string) => { touch(); setDraft(d => d.filter(c => c.id !== id)); };
  const merge = (fromId: string, intoId: string) => {
    touch();
    setDraft(d => {
      const from = d.find(c => c.id === fromId);
      if (!from) return d;
      return d.filter(c => c.id !== fromId).map(c => (c.id === intoId ? { ...c, members: [...c.members, ...from.members], count: c.count + from.count } : c));
    });
  };
  const canOpen = draft.filter(c => c.label.trim()).length >= 2;

  if (state.stage === 'clustering') return (
    <div className="flex flex-col items-center justify-center gap-6 py-16 text-center">
      <motion.div animate={{ rotate: 360 }} transition={{ repeat: Infinity, duration: 2.5, ease: 'linear' }}>
        <Sparkles className="w-16 h-16 text-brand-400" />
      </motion.div>
      <h2 className="text-3xl md:text-4xl font-black">Organizando as ideias do grupo…</h2>
      <p className="text-gray-400">Juntando frases com o mesmo sentido em temas.</p>
    </div>
  );

  if (state.stage === 'review') return (
    <div className="w-full max-w-4xl mx-auto space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-3xl font-black">Temas encontrados</h2>
          <MethodTag state={state} />
        </div>
        {controls && (
          <div className="flex items-center gap-3">
            {reviewLeft != null ? (
              <>
                <span className="text-gray-300 flex items-center gap-1"><Clock className="w-4 h-4" /> Votação abre em <strong className="text-white">{reviewLeft}s</strong></span>
                <button onClick={onHold} className="px-4 py-2 rounded-xl bg-white/10 hover:bg-white/20 flex items-center gap-2 text-sm"><Pause className="w-4 h-4" /> Ajustar</button>
              </>
            ) : <span className="text-amber-300 text-sm">Pausado para ajustes</span>}
            <button disabled={!canOpen} onClick={() => onOpen?.(edited ? draft : undefined)} className="btn-primary flex items-center gap-2 disabled:opacity-40">
              <Play className="w-4 h-4" /> Abrir votação
            </button>
          </div>
        )}
        {!controls && reviewLeft != null && <span className="text-gray-300">Votação abre em {reviewLeft}s</span>}
      </div>

      <div className="grid md:grid-cols-2 gap-3">
        <AnimatePresence>
          {(controls ? draft : state.clusters).map((c, i) => (
            <motion.div key={c.id} layout initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, scale: 0.9 }} transition={{ delay: i * 0.05 }}
              className="bg-gray-900 border border-white/10 rounded-2xl p-4">
              <div className="flex items-center gap-2">
                {controls ? (
                  <input value={c.label} onChange={e => rename(c.id, e.target.value)} maxLength={60}
                    className="flex-1 bg-transparent text-xl font-black border-b border-white/10 focus:border-brand-400 outline-none" />
                ) : <span className="flex-1 text-xl font-black">{c.label}</span>}
                <span className="text-xs text-gray-400 whitespace-nowrap">{c.count} ideia{c.count !== 1 ? 's' : ''}</span>
              </div>
              <Members members={c.members} max={5} />
              {controls && (
                <div className="flex items-center gap-3 mt-3 text-xs text-gray-400">
                  <label className="flex items-center gap-1"><Merge className="w-3.5 h-3.5" />
                    <select value="" onChange={e => e.target.value && merge(c.id, e.target.value)} className="bg-gray-800 rounded px-1 py-0.5 w-36">
                      <option value="">Juntar com…</option>
                      {draft.filter(o => o.id !== c.id).map(o => <option key={o.id} value={o.id}>{o.label}</option>)}
                    </select>
                  </label>
                  <button onClick={() => remove(c.id)} className="flex items-center gap-1 hover:text-red-400 whitespace-nowrap"><Trash2 className="w-3.5 h-3.5" /> Tirar da votação</button>
                </div>
              )}
            </motion.div>
          ))}
        </AnimatePresence>
      </div>
    </div>
  );

  if (state.stage === 'voting') return (
    <div className="w-full max-w-4xl mx-auto space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-3xl font-black flex items-center gap-2"><Vote className="w-8 h-8 text-brand-400" /> Votação aberta</h2>
          <p className="text-gray-400">Cada pessoa escolhe até {state.maxVotes} temas no celular.</p>
        </div>
        <div className="text-right">
          <div className="text-4xl font-black text-brand-400">{voters ?? state.voters}/{state.total}</div>
          <div className="text-xs text-gray-400">votaram{voteLeft != null ? ` · ${voteLeft}s` : ''}</div>
        </div>
      </div>
      <div className="grid md:grid-cols-2 gap-3">
        {state.clusters.map((c, i) => (
          <motion.div key={c.id} initial={{ opacity: 0, scale: 0.9 }} animate={{ opacity: 1, scale: 1 }} transition={{ delay: i * 0.06 }}
            className="bg-gray-900 border border-white/10 rounded-2xl p-4">
            <div className="text-xl font-black">{c.label}</div>
            <Members members={c.members} max={3} />
          </motion.div>
        ))}
      </div>
      <p className="text-xs text-gray-500">Os votos ficam escondidos até o fim, para ninguém ir atrás da maioria.</p>
      {controls && <div className="flex justify-end"><button onClick={onClose} className="btn-primary">Encerrar votação e ver ranking</button></div>}
    </div>
  );

  // result
  return (
    <div className="w-full max-w-3xl mx-auto space-y-6">
      <div className="text-center">
        <Trophy className="w-12 h-12 text-amber-400 mx-auto mb-2" />
        <h2 className="text-3xl md:text-4xl font-black">Prioridades do grupo</h2>
        <p className="text-gray-400">{state.voters} pessoa{state.voters !== 1 ? 's' : ''} votaram</p>
      </div>
      {state.clusters.length ? <PriorityRanking clusters={state.clusters} maxVotes={state.maxVotes} /> : <p className="text-center text-gray-400">Nenhuma ideia enviada.</p>}
      <div className="flex justify-between items-center">
        <MethodTag state={state} />
        {onNext && <button onClick={onNext} className="btn-primary">Continuar</button>}
      </div>
    </div>
  );
}

// ── Tela do participante ────────────────────────────────────────────────────

/** Até 3 ideias curtas. onChange mantém o que foi digitado para o envio automático no fim do tempo. */
export function PriorityIdeasInput({ onSubmit, onChange }: { onSubmit: (ideas: string[]) => void; onChange?: (ideas: string[], draft: string) => void }) {
  const [ideas, setIdeas] = useState<string[]>([]);
  const [draft, setDraft] = useState('');
  useEffect(() => { onChange?.(ideas, draft); }, [ideas, draft]);
  const add = () => {
    const t = draft.trim();
    if (!t || ideas.length >= 3) return;
    setIdeas([...ideas, t]);
    setDraft('');
  };
  const pending = [...ideas, draft.trim()].filter(Boolean).slice(0, 3);
  return (
    <div className="flex flex-col gap-3 flex-1">
      <p className="text-gray-400 text-sm text-center">Escreva até 3 ideias curtas (palavras ou frases)</p>
      <p className="text-amber-300/90 text-xs text-center">Não cite nomes de empresas, pessoas ou contratos: as ideias são organizadas por IA.</p>
      <div className="flex flex-wrap gap-2 justify-center">
        {ideas.map((idea, i) => (
          <motion.span key={idea + i} initial={{ scale: 0.6, opacity: 0 }} animate={{ scale: 1, opacity: 1 }}
            className="bg-brand-500/20 border border-brand-400/40 rounded-full px-3 py-1 text-sm flex items-center gap-2">
            {idea}
            <button aria-label="Remover" onClick={() => setIdeas(ideas.filter((_, j) => j !== i))} className="text-gray-400 hover:text-white">×</button>
          </motion.span>
        ))}
      </div>
      {ideas.length < 3 && (
        <div className="flex gap-2">
          <input
            value={draft}
            onChange={e => setDraft(e.target.value)}
            onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); add(); } }}
            placeholder={ideas.length ? 'outra ideia…' : 'sua ideia…'}
            className="input-field text-lg flex-1"
            maxLength={60}
            autoFocus
          />
          <button onClick={add} disabled={!draft.trim()} aria-label="Adicionar ideia" className="px-4 rounded-xl bg-white/10 font-bold text-xl disabled:opacity-40">+</button>
        </div>
      )}
      <button onClick={() => onSubmit(pending)} disabled={!pending.length} className="btn-primary py-4 text-lg disabled:opacity-40">
        Enviar {pending.length > 1 ? `${pending.length} ideias` : 'ideia'}
      </button>
    </div>
  );
}

export function PriorityPlayerView({ state, voted, onVote }: { state: PriorityState; voted: string[] | null; onVote: (ids: string[]) => void }) {
  const [picked, setPicked] = useState<string[]>([]);
  const voteLeft = useCountdown(state.voteMs, state.stage);
  useEffect(() => { setPicked([]); }, [state.questionId, state.stage]);
  const labels = useMemo(() => Object.fromEntries(state.clusters.map(c => [c.id, c.label])), [state.clusters]);

  if (state.stage === 'clustering' || state.stage === 'review') return (
    <div className="flex-1 flex flex-col items-center justify-center gap-4 text-center p-6">
      <motion.div animate={{ scale: [1, 1.15, 1] }} transition={{ repeat: Infinity, duration: 1.6 }}><Sparkles className="w-14 h-14 text-brand-400" /></motion.div>
      <h2 className="text-2xl font-black">Organizando as ideias do grupo…</h2>
      <p className="text-gray-400 text-sm">Em instantes você vota nos temas mais importantes.</p>
    </div>
  );

  if (state.stage === 'voting') {
    if (voted) return (
      <div className="flex-1 flex flex-col items-center justify-center gap-3 text-center p-6">
        <div className="text-6xl">🗳️</div>
        <h2 className="text-2xl font-black">Voto registrado</h2>
        <p className="text-gray-300">{voted.map(id => labels[id]).filter(Boolean).join(' · ')}</p>
        <p className="text-gray-500 text-sm">O ranking aparece quando a votação fechar.</p>
      </div>
    );
    const toggle = (id: string) => setPicked(p => p.includes(id) ? p.filter(x => x !== id) : p.length >= state.maxVotes ? p : [...p, id]);
    return (
      <div className="flex-1 flex flex-col gap-3 p-4 max-w-lg mx-auto w-full">
        <div className="flex justify-between items-center">
          <h2 className="text-lg font-black">Escolha até {state.maxVotes} prioridades</h2>
          {voteLeft != null && <span className="text-brand-400 font-bold">{voteLeft}s</span>}
        </div>
        {state.clusters.map(c => {
          const on = picked.includes(c.id);
          const full = !on && picked.length >= state.maxVotes;
          return (
            <motion.button key={c.id} whileTap={{ scale: 0.97 }} onClick={() => toggle(c.id)} disabled={full}
              className={clsx('text-left rounded-2xl p-4 border-2 transition-all', on ? 'border-brand-400 bg-brand-500/20' : 'border-white/10 bg-gray-900', full && 'opacity-40')}>
              <div className="flex items-center justify-between gap-2">
                <span className="font-black text-lg">{c.label}</span>
                <span className={clsx('w-7 h-7 rounded-full border-2 flex items-center justify-center text-sm font-black', on ? 'bg-brand-500 border-brand-400' : 'border-white/30')}>
                  {on ? picked.indexOf(c.id) + 1 : ''}
                </span>
              </div>
              <Members members={c.members} max={3} />
            </motion.button>
          );
        })}
        <button onClick={() => onVote(picked)} disabled={!picked.length} className="btn-primary py-4 text-lg disabled:opacity-40 sticky bottom-3">
          Votar ({picked.length}/{state.maxVotes})
        </button>
      </div>
    );
  }

  return (
    <div className="flex-1 flex flex-col gap-4 p-4 max-w-lg mx-auto w-full">
      <h2 className="text-2xl font-black text-center">🏆 Prioridades do grupo</h2>
      {state.clusters.length ? <PriorityRanking clusters={state.clusters} /> : <p className="text-center text-gray-400">Nenhuma ideia enviada.</p>}
      <p className="text-gray-500 text-sm text-center">Aguardando o apresentador…</p>
    </div>
  );
}
