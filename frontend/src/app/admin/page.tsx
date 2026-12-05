'use client';
import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { ArrowLeft, ShieldCheck, UserCheck, UserX } from 'lucide-react';
import Link from 'next/link';
import { useAuthStore } from '@/stores/authStore';
import { adminApi } from '@/lib/api';

interface AdminUser {
  id: string;
  name: string;
  email: string;
  role: 'ADMIN' | 'USER';
  isActive: boolean;
  createdAt: string;
}

export default function AdminPage() {
  const router = useRouter();
  const { user } = useAuthStore();
  const qc = useQueryClient();

  useEffect(() => {
    if (!user) router.replace('/login');
    else if (user.role !== 'ADMIN') router.replace('/dashboard');
  }, [user]);

  const { data: users = [], isLoading } = useQuery<AdminUser[]>({
    queryKey: ['admin-users'],
    queryFn: adminApi.users,
    enabled: user?.role === 'ADMIN',
  });

  const toggle = useMutation({
    mutationFn: ({ id, isActive }: { id: string; isActive: boolean }) =>
      adminApi.toggleUser(id, isActive),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['admin-users'] }); toast.success('Atualizado'); },
    onError: () => toast.error('Erro ao atualizar'),
  });

  if (!user || user.role !== 'ADMIN') return null;

  return (
    <div className="min-h-screen bg-gray-950 text-white">
      <div className="max-w-4xl mx-auto px-6 py-10">
        {/* Header */}
        <div className="flex items-center gap-4 mb-8">
          <Link href="/dashboard" className="text-gray-500 hover:text-white transition-colors">
            <ArrowLeft className="w-5 h-5" />
          </Link>
          <div className="flex items-center gap-3">
            <ShieldCheck className="w-6 h-6 text-brand-400" />
            <h1 className="text-2xl font-display font-bold">Painel Admin</h1>
          </div>
        </div>

        <p className="text-gray-500 text-sm mb-6">
          Gerencie quem pode criar quizzes. Usuários inativos conseguem fazer login mas não criam conteúdo.
        </p>

        {isLoading ? (
          <div className="flex justify-center py-20">
            <div className="w-8 h-8 border-4 border-brand-500 border-t-transparent rounded-full animate-spin" />
          </div>
        ) : (
          <div className="space-y-3">
            {users.map(u => (
              <div key={u.id} className="card flex items-center justify-between gap-4">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <p className="font-semibold truncate">{u.name}</p>
                    {u.role === 'ADMIN' && (
                      <span className="text-xs bg-brand-900 text-brand-300 px-2 py-0.5 rounded-full font-medium">Admin</span>
                    )}
                  </div>
                  <p className="text-sm text-gray-500 truncate">{u.email}</p>
                </div>

                {u.role === 'ADMIN' ? (
                  <span className="text-xs text-brand-400 font-medium shrink-0">Sempre ativo</span>
                ) : (
                  <button
                    onClick={() => toggle.mutate({ id: u.id, isActive: !u.isActive })}
                    disabled={toggle.isPending}
                    className={`flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-semibold transition-all shrink-0 ${
                      u.isActive
                        ? 'bg-green-900/40 text-green-400 hover:bg-red-900/40 hover:text-red-400'
                        : 'bg-gray-800 text-gray-400 hover:bg-green-900/40 hover:text-green-400'
                    }`}
                  >
                    {u.isActive ? <UserCheck className="w-4 h-4" /> : <UserX className="w-4 h-4" />}
                    {u.isActive ? 'Ativo' : 'Inativo'}
                  </button>
                )}
              </div>
            ))}

            {users.length === 0 && (
              <p className="text-center text-gray-600 py-12">Nenhum usuário encontrado.</p>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
