'use client';
import { Suspense, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';

// /live sem PIN: leva ao placar da sala (?pin=) ou pede o PIN, com atalho para o painel.
function LiveEntry() {
  const router = useRouter();
  const sp = useSearchParams();
  const [pin, setPin] = useState('');

  useEffect(() => {
    const p = (sp.get('pin') || '').replace(/\D/g, '');
    if (p.length === 6) router.replace(`/live/${p}`);
  }, [sp, router]);

  const go = () => { if (pin.length === 6) router.push(`/live/${pin}`); };

  return (
    <div className="min-h-screen bg-gray-950 text-white flex flex-col items-center justify-center p-6 gap-6">
      <h1 className="text-2xl font-bold">Dashboard ao vivo</h1>
      <p className="text-gray-400 text-center max-w-sm">Digite o PIN da sala para abrir o placar no projetor.</p>
      <input
        value={pin}
        onChange={e => setPin(e.target.value.replace(/\D/g, '').slice(0, 6))}
        onKeyDown={e => { if (e.key === 'Enter') go(); }}
        inputMode="numeric"
        placeholder="000000"
        aria-label="PIN da sala"
        className="input-field text-center text-3xl font-black tracking-[0.4em] h-16 max-w-xs"
      />
      <button onClick={go} disabled={pin.length !== 6} className="btn-primary px-10 py-4">Abrir</button>
      <Link href="/dashboard" className="text-gray-400 hover:text-white text-sm underline underline-offset-2">Ir para o painel</Link>
    </div>
  );
}

export default function LivePage() {
  return <Suspense fallback={null}><LiveEntry /></Suspense>;
}
