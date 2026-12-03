import React, { useEffect, useMemo, useState } from 'react';
import { useApp } from '../contexts/AppContext';
import { AlertTriangle, CheckCircle2, Clock, Copy, MessageCircle, RefreshCw } from 'lucide-react';
import { accessRequest } from '../lib/access';
import { buildInviteUrl, buildInviteWhatsAppUrl } from '../utils/inviteLink';

interface AccountRow {
  user_id: string;
  organization_id: string;
  name: string;
  login: string;
  role: 'coach' | 'athlete';
  active: boolean;
  platform_admin: boolean;
  athlete_id: string | null;
}

interface InvitationRow {
  id: string;
  name: string;
  email: string;
  role: 'coach' | 'athlete';
  athlete_id: string | null;
  expires_at: string;
  accepted_at: string | null;
}

export default function AccessManagement() {
  const { account, athletes, theme } = useApp();
  const isLight = theme === 'light';
  const [accounts, setAccounts] = useState<AccountRow[]>([]);
  const [invitations, setInvitations] = useState<InvitationRow[]>([]);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<'athlete' | 'coach'>('athlete');
  const [athleteId, setAthleteId] = useState('');
  const [organizationName, setOrganizationName] = useState('');
  const [link, setLink] = useState('');
  const [inviteName, setInviteName] = useState('');
  const [inviteEmail, setInviteEmail] = useState('');
  const [message, setMessage] = useState('');
  const [errorMessage, setErrorMessage] = useState('');
  const [saving, setSaving] = useState(false);

  const load = async () => {
    try {
      const response = await accessRequest('list');
      setAccounts(response.accounts || []);
      setInvitations(response.invitations || []);
    } catch (error: any) {
      setErrorMessage(error.message);
    }
  };

  useEffect(() => {
    if (account?.role === 'coach') {
      void load();
    }
  }, [account?.user_id]);

  const isPreviewHost =
    typeof window !== 'undefined' &&
    (window.location.hostname.includes('ais-dev-') ||
      window.location.hostname === 'localhost' ||
      window.location.hostname === '127.0.0.1');

  const existingAthleteAccount = useMemo(() => {
    if (role !== 'athlete' || !athleteId) return null;
    return accounts.find((acc) => acc.athlete_id === athleteId) || null;
  }, [accounts, athleteId, role]);

  if (account?.role !== 'coach') {
    return <p className="p-6 text-sm font-medium">Acesso exclusivo do treinador.</p>;
  }

  const cardClass = isLight
    ? 'rounded-3xl border border-slate-200 bg-white p-5 sm:p-6 shadow-sm'
    : 'rounded-3xl border border-emerald-500/25 bg-slate-900/60 p-5 sm:p-6';
  const inputClass = isLight
    ? 'w-full mt-1.5 min-h-[44px] rounded-xl border border-slate-300 bg-white text-slate-900 px-3.5 py-2.5 text-sm outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-500/20'
    : 'w-full mt-1.5 min-h-[44px] rounded-xl border border-emerald-500/25 bg-slate-950/70 text-white px-3.5 py-2.5 text-sm outline-none focus:border-emerald-400 focus:ring-2 focus:ring-emerald-500/20';
  const buttonClass =
    'min-h-[42px] rounded-xl bg-emerald-700 hover:bg-emerald-600 text-white px-4 py-2.5 font-black uppercase text-xs tracking-wide transition-colors disabled:opacity-50 inline-flex items-center justify-center gap-2 cursor-pointer';

  const invite = async (params: any) => {
    setSaving(true);
    setMessage('');
    setErrorMessage('');
    setLink('');
    try {
      const response = await accessRequest('invite', params);
      const generatedLink = buildInviteUrl(location.origin, location.pathname, response.token);
      setInviteName(params.name || '');
      setInviteEmail(params.email || '');
      setLink(generatedLink);
      setMessage('Convite criado. Válido por 7 dias e para um único uso. Compartilhe o link com o destinatário.');
      await load();
    } catch (error: any) {
      setErrorMessage(error.message);
    } finally {
      setSaving(false);
    }
  };

  const resolveResetEmail = (acc: AccountRow) => {
    if (acc.login.includes('@')) return acc.login;
    const matchedAthlete = athletes.find((ath) => ath.id === acc.athlete_id);
    if (matchedAthlete?.email?.includes('@')) return matchedAthlete.email.trim().toLowerCase();
    return 'recuperacao@accounts.prorunlb.invalid';
  };

  const formatShortDate = (iso: string) => {
    const parsed = new Date(iso);
    if (Number.isNaN(parsed.getTime())) return '';
    return parsed.toLocaleDateString('pt-BR');
  };

  return (
    <main className={`max-w-4xl mx-auto p-4 sm:p-6 space-y-6 ${isLight ? 'text-slate-900' : 'text-white'}`}>
      <header className="space-y-1">
        <h1 className="text-2xl font-black uppercase italic">Acessos ProRun</h1>
        <p className={`text-sm ${isLight ? 'text-slate-600' : 'text-slate-300'}`}>
          {account.platform_admin
            ? 'Gerencie treinadores e alunos por organização.'
            : 'Convide e gerencie os alunos da sua organização.'}
        </p>
      </header>

      {isPreviewHost && (
        <div
          className={`rounded-2xl border p-4 text-xs flex items-start gap-2.5 ${
            isLight
              ? 'border-amber-300 bg-amber-50 text-amber-900'
              : 'border-amber-500/30 bg-amber-500/10 text-amber-200'
          }`}
        >
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>
            Você está no ambiente de desenvolvimento/preview. Para enviar convites a alunos, gere o link acessando o domínio publicado do aplicativo.
          </span>
        </div>
      )}

      <form
        className={`${cardClass} space-y-4`}
        onSubmit={(e) => {
          e.preventDefault();
          void invite({ name, email, role, athleteId, organizationName });
        }}
      >
        <h2 className="font-black uppercase italic text-emerald-600">Criar convite</h2>

        <label className="block text-xs font-bold uppercase tracking-wider">
          Perfil
          <select
            value={role}
            onChange={(e) => setRole(e.target.value as 'athlete' | 'coach')}
            className={inputClass}
          >
            <option value="athlete">Aluno</option>
            {account.platform_admin && <option value="coach">Treinador — nova organização</option>}
          </select>
        </label>

        {role === 'coach' ? (
          <label className="block text-xs font-bold uppercase tracking-wider">
            Organização
            <input
              className={inputClass}
              value={organizationName}
              onChange={(e) => setOrganizationName(e.target.value)}
              placeholder="Nome da assessoria"
            />
          </label>
        ) : (
          <label className="block text-xs font-bold uppercase tracking-wider">
            Aluno cadastrado
            <select
              required
              className={inputClass}
              value={athleteId}
              onChange={(e) => {
                const nextId = e.target.value;
                setAthleteId(nextId);
                const selected = athletes.find((a) => a.id === nextId);
                if (selected) {
                  setName(selected.name);
                  if (selected.email) {
                    setEmail(selected.email.trim());
                  }
                }
              }}
            >
              <option value="">Selecione o aluno</option>
              {athletes.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
            </select>
          </label>
        )}

        {existingAthleteAccount && (
          <div
            className={`rounded-2xl border p-3.5 text-xs flex flex-wrap items-center justify-between gap-3 ${
              isLight
                ? 'border-amber-300 bg-amber-50 text-amber-900'
                : 'border-amber-500/30 bg-amber-500/10 text-amber-200'
            }`}
          >
            <span>
              Este aluno já possui acesso cadastrado ({existingAthleteAccount.login}). Para definir nova senha, use <strong>Redefinir acesso</strong>.
            </span>
            {existingAthleteAccount.active && (
              <button
                type="button"
                disabled={saving}
                className={buttonClass}
                onClick={() =>
                  void invite({
                    name: existingAthleteAccount.name,
                    email: resolveResetEmail(existingAthleteAccount),
                    role: existingAthleteAccount.role,
                    resetUserId: existingAthleteAccount.user_id,
                  })
                }
              >
                <RefreshCw className="w-3.5 h-3.5" />
                Redefinir acesso agora
              </button>
            )}
          </div>
        )}

        <label className="block text-xs font-bold uppercase tracking-wider">
          Nome
          <input
            required
            className={inputClass}
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        </label>

        <label className="block text-xs font-bold uppercase tracking-wider">
          E-mail do convite
          <input
            required
            type="email"
            className={inputClass}
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="email@exemplo.com"
          />
        </label>

        <p className={`text-sm ${isLight ? 'text-slate-600' : 'text-slate-300'}`}>
          {role === 'coach'
            ? 'Treinador: prescrição manual e análise por IA dos próprios atletas. Periodização por IA bloqueada.'
            : 'Aluno: acesso apenas ao próprio perfil e aos treinos liberados. O aluno precisará informar este mesmo e-mail ao abrir o link.'}
        </p>

        <button disabled={saving || Boolean(existingAthleteAccount)} className={buttonClass}>
          {saving ? 'Criando…' : 'Criar link de convite'}
        </button>
      </form>

      {errorMessage && (
        <p
          role="alert"
          className={`rounded-2xl border p-4 text-sm font-semibold ${
            isLight
              ? 'border-red-300 bg-red-50 text-red-800'
              : 'border-red-500/30 bg-red-500/10 text-red-300'
          }`}
        >
          {errorMessage}
        </p>
      )}

      {message && (
        <p
          role="status"
          className={`rounded-2xl border p-4 text-sm font-medium ${
            isLight
              ? 'border-emerald-300 bg-emerald-50 text-emerald-900'
              : 'border-emerald-500/25 bg-emerald-500/10 text-emerald-200'
          }`}
        >
          {message}
        </p>
      )}

      {link && (
        <div
          className={`rounded-2xl border p-4 sm:p-5 space-y-3 ${
            isLight
              ? 'border-emerald-300 bg-emerald-50/70'
              : 'border-emerald-500/25 bg-emerald-500/10'
          }`}
        >
          <label className="block text-xs font-bold uppercase tracking-wider">
            Link de convite (uso único · validade 7 dias)
            <input
              readOnly
              className={inputClass}
              value={link}
              onFocus={(e) => e.target.select()}
            />
          </label>
          <div className="flex flex-wrap gap-2.5">
            <button
              type="button"
              className={buttonClass}
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(link);
                  setMessage('Link copiado para a área de transferência.');
                } catch {
                  setMessage('Selecione o link acima para copiar.');
                }
              }}
            >
              <Copy className="w-4 h-4" />
              Copiar link
            </button>
            <a
              href={buildInviteWhatsAppUrl({
                name: inviteName,
                email: inviteEmail,
                link,
              })}
              target="_blank"
              rel="noopener noreferrer"
              className={buttonClass}
            >
              <MessageCircle size={18} aria-hidden="true" className="shrink-0" />
              Enviar pelo WhatsApp
            </a>
          </div>
          <p className={`text-xs ${isLight ? 'text-slate-600' : 'text-slate-300'}`}>
            O aluno deve abrir o link uma única vez, confirmar o e-mail ({inviteEmail}) e cadastrar a senha.
          </p>
        </div>
      )}

      {invitations.length > 0 && (
        <section className={`${cardClass} space-y-3`}>
          <h2 className="font-black uppercase italic">Histórico recente de convites</h2>
          <div className="space-y-2.5">
            {invitations.map((inv) => {
              const isUsed = Boolean(inv.accepted_at);
              const isExpired = !isUsed && new Date(inv.expires_at).getTime() <= Date.now();
              return (
                <article
                  key={inv.id}
                  className={`rounded-2xl border p-3.5 flex flex-wrap items-center justify-between gap-3 ${
                    isLight ? 'border-slate-200 bg-slate-50/70' : 'border-slate-700 bg-slate-950/40'
                  }`}
                >
                  <div className="min-w-0">
                    <p className="font-bold text-sm break-words">{inv.name}</p>
                    <p className={`text-xs break-all ${isLight ? 'text-slate-600' : 'text-slate-400'}`}>
                      {inv.email}
                    </p>
                  </div>
                  <div className="flex items-center gap-2 text-xs font-bold">
                    {isUsed ? (
                      <span className="inline-flex items-center gap-1.5 text-emerald-600 dark:text-emerald-400">
                        <CheckCircle2 className="w-4 h-4" />
                        Utilizado em {formatShortDate(inv.accepted_at!)}
                      </span>
                    ) : isExpired ? (
                      <span className="inline-flex items-center gap-1.5 text-red-600 dark:text-red-400">
                        <AlertTriangle className="w-4 h-4" />
                        Expirado em {formatShortDate(inv.expires_at)}
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1.5 text-amber-600 dark:text-amber-400">
                        <Clock className="w-4 h-4" />
                        Aguardando ativação (até {formatShortDate(inv.expires_at)})
                      </span>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        </section>
      )}

      <section className={`${cardClass} space-y-4`}>
        <h2 className="font-black uppercase italic">Acessos cadastrados</h2>
        {accounts.map((a) => {
          const resetEmail = resolveResetEmail(a);
          return (
            <article
              key={a.user_id}
              className={`rounded-2xl border p-4 flex flex-wrap gap-3 items-center justify-between ${
                isLight ? 'border-slate-200 bg-slate-50/60' : 'border-slate-700 bg-slate-950/40'
              }`}
            >
              <div className="min-w-0">
                <p className="font-bold break-words">{a.name}</p>
                <p className={`text-sm break-all ${isLight ? 'text-slate-600' : 'text-slate-300'}`}>
                  {a.login} · {a.platform_admin ? 'Administrador' : a.role === 'coach' ? 'Treinador' : 'Aluno'} ·{' '}
                  {a.active ? 'Ativo' : 'Desativado'}
                </p>
              </div>
              {!a.platform_admin && a.user_id !== account.user_id && (
                <div className="flex flex-wrap gap-2">
                  <button
                    disabled={saving}
                    className={buttonClass}
                    onClick={async () => {
                      setSaving(true);
                      setErrorMessage('');
                      try {
                        await accessRequest('toggle', { userId: a.user_id, active: !a.active });
                        await load();
                      } catch (error: any) {
                        setErrorMessage(error.message);
                      } finally {
                        setSaving(false);
                      }
                    }}
                  >
                    {a.active ? 'Desativar' : 'Ativar'}
                  </button>
                  {a.active && (
                    <button
                      disabled={saving}
                      className={buttonClass}
                      onClick={() =>
                        void invite({
                          name: a.name,
                          email: resetEmail,
                          role: a.role,
                          resetUserId: a.user_id,
                        })
                      }
                    >
                      Redefinir acesso
                    </button>
                  )}
                </div>
              )}
            </article>
          );
        })}
        {!accounts.length && (
          <p className={`text-sm ${isLight ? 'text-slate-600' : 'text-slate-400'}`}>
            Nenhum outro acesso cadastrado.
          </p>
        )}
      </section>
    </main>
  );
}
