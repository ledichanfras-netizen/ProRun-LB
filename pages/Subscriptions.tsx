import { BillingExpiryCard } from '../components/BillingExpiryCard';
import { getWorkoutDateString } from '../utils/time';
import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Calendar,
  CheckCircle,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Clock,
  CreditCard,
  Download,
  Plus,
  Receipt,
  RefreshCw,
  Search,
  Settings,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import { useApp } from '../contexts/AppContext';
import { billingRequest, refreshBilling, type BillingOverview } from '../lib/billing';
import {
  billingDaysBetween,
  billingEntitlement,
  billingToday,
  buildBillingSchedule,
  moneyBRL,
  parseMoneyCents,
  shiftBillingDate,
  type BillingInstallment,
  type BillingInvoice,
  type BillingMembership,
} from '../utils/billing';
import {
  buildBillingCsv,
  buildMonthlyBillingBuckets,
  buildPersonBillingSummaries,
  computeBillingPeriodStats,
  filterBillingInvoices,
  formatMonthLabel,
  isInvoiceOverdue,
  listAvailableBillingMonths,
  normalizeBillingSearch,
  shiftMonthKey,
  type BillingInvoiceFilter,
  type BillingPeriodMode,
  type BillingSubjectFilter,
} from '../utils/billingAnalytics';

type ManagerTab = 'people' | 'monthly' | 'invoices' | 'gateway';

const formatBrDate = (value: string | null) =>
  value ? value.slice(0, 10).split('-').reverse().join('/') : '—';

const methodNames: Record<string, string> = {
  pix: 'Pix',
  dinheiro: 'Dinheiro',
  transferencia: 'Transferência',
  cartao: 'Cartão',
  outro: 'Outro',
  mercado_pago: 'Mercado Pago',
};

const invoiceStatusLabel = (i: BillingInvoice, today: string) =>
  i.status === 'paid'
    ? 'Pago'
    : i.status === 'cancelled'
      ? 'Cancelado'
      : i.status === 'reversed'
        ? 'Estornado'
        : i.due_date < today
          ? 'Vencido'
          : 'Pendente';

async function downloadReceiptPdf(i: BillingInvoice) {
  const { jsPDF } = await import('jspdf');
  const pdf = new jsPDF();
  pdf.setTextColor(4, 120, 87);
  pdf.setFontSize(22);
  pdf.text('ProRun LB', 20, 25);
  pdf.setFontSize(16);
  pdf.text('Recibo de pagamento', 20, 40);
  pdf.setTextColor(30, 41, 59);
  pdf.setFontSize(11);
  const lines = [
    `Recebedor: ${i.issuer_name || 'Responsável'}`,
    `Recebido de: ${i.subject_name}`,
    `Valor: ${moneyBRL(i.amount_cents)}`,
    `Período: ${formatBrDate(i.period_start)} a ${formatBrDate(i.period_end)}`,
    `Data do recebimento: ${formatBrDate(i.paid_at)}`,
    `Parcela: ${i.installment_number || 1}/${i.installment_count || 1}`,
    `Forma de pagamento: ${methodNames[i.paid_method || ''] || 'Confirmado'}`,
    `Identificador: ${i.id}`,
  ];
  let y = 60;
  for (const line of lines) {
    const wrapped = pdf.splitTextToSize(line, 170);
    pdf.text(wrapped, 20, y);
    y += wrapped.length * 7 + 6;
  }
  pdf.save('Recibo-ProRun-' + i.id.slice(0, 8) + '.pdf');
}

export default function Subscriptions() {
  const { account, refreshData, refreshSubscription, athletePlans, theme } = useApp();
  const isLight = theme === 'light';
  const today = billingToday();

  const [data, setData] = useState<BillingOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  // Manager navigation & filters
  const [activeTab, setActiveTab] = useState<ManagerTab>('people');
  const [periodMode, setPeriodMode] = useState<BillingPeriodMode>('month');
  const [selectedMonth, setSelectedMonth] = useState<string>(today.slice(0, 7));
  const [invoiceFilter, setInvoiceFilter] = useState<BillingInvoiceFilter>('all');
  const [subjectFilter, setSubjectFilter] = useState<BillingSubjectFilter>('all');
  const [search, setSearch] = useState('');
  const [expandedMemberIds, setExpandedMemberIds] = useState<Record<string, boolean>>({});

  // Create / Edit plan state
  const [editing, setEditing] = useState<BillingMembership | null | undefined>(undefined);
  const [target, setTarget] = useState('');
  const [amount, setAmount] = useState('');
  const [months, setMonths] = useState(1);
  const [due, setDue] = useState(today);
  const [enabled, setEnabled] = useState(false);
  const [grace, setGrace] = useState(0);
  const [courtesy, setCourtesy] = useState('');
  const [isCycle, setIsCycle] = useState(false);
  const [paymentSchedule, setPaymentSchedule] = useState<'full' | 'monthly'>('full');
  const [contractEnd, setContractEnd] = useState('');
  const [cycleLabel, setCycleLabel] = useState('');
  const [renewing, setRenewing] = useState(false);

  // Manual receipt & correction modals
  const [manual, setManual] = useState<BillingInvoice | null>(null);
  const [method, setMethod] = useState('pix');
  const [paidDate, setPaidDate] = useState(today);
  const [note, setNote] = useState('');
  const [correcting, setCorrecting] = useState<{
    invoice: BillingInvoice;
    action: 'cancel' | 'reverse_manual';
  } | null>(null);
  const [correctionReason, setCorrectionReason] = useState('');

  // Mercado Pago settings
  const [showSettings, setShowSettings] = useState(false);
  const [clientId, setClientId] = useState('');
  const [clientSecret, setClientSecret] = useState('');
  const [webhookSecret, setWebhookSecret] = useState('');

  useEffect(() => {
    if (manual) {
      document.getElementById('manual-receipt')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }, [manual?.id]);

  useEffect(() => {
    if (editing !== undefined) {
      document.getElementById('membership-form')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }, [editing]);

  const load = async () => {
    try {
      const response = await billingRequest('overview');
      setData(response);
      setError('');
      refreshBilling();
      await refreshSubscription();
    } catch (e: any) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
    const params = new URLSearchParams(location.hash.split('?')[1] || '');
    if (params.get('connection') === 'ok') {
      setMessage('Conta Mercado Pago conectada. Os recebimentos serão enviados para essa conta.');
    }
    if (params.get('connection') === 'error') {
      setError('Não foi possível conectar a conta. Confira a configuração e tente novamente.');
    }
  }, [account?.user_id]);

  useEffect(() => {
    const onFocus = () => void load();
    window.addEventListener('focus', onFocus);
    return () => window.removeEventListener('focus', onFocus);
  }, [account?.user_id]);

  const perform = async (action: () => Promise<void>, success?: string) => {
    setBusy(true);
    setError('');
    setMessage('');
    try {
      await action();
      if (success) setMessage(success);
      await load();
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };

  const startEdit = (m: BillingMembership | null, newTerm = false) => {
    setEditing(m);
    setRenewing(newTerm);
    setTarget('');
    setAmount(m ? (m.amount_cents / 100).toFixed(2).replace('.', ',') : '');
    setMonths(m?.months || 1);
    setEnabled(m?.enabled || false);
    setGrace(m?.grace_days || 0);
    setCourtesy(m?.complimentary_until || '');
    setIsCycle(m?.plan_kind === 'periodization');
    setPaymentSchedule(m?.payment_schedule || 'full');
    setCycleLabel(m?.cycle_label || '');
    const lastEnd = m
      ? data?.invoices
          .filter((i) => i.membership_id === m.id && i.status !== 'cancelled')
          .map((i) => i.period_end)
          .sort()
          .pop()
      : null;
    const start =
      newTerm && lastEnd && lastEnd >= today
        ? shiftBillingDate(lastEnd, 1)
        : newTerm
          ? today
          : m?.first_due_date || today;
    setDue(start);
    setContractEnd(
      newTerm && m?.contract_end
        ? shiftBillingDate(start, billingDaysBetween(m.first_due_date, m.contract_end))
        : m?.contract_end || ''
    );
  };

  const openCheckout = (i: BillingInvoice) =>
    void perform(async () => {
      const response = await billingRequest('checkout', { invoiceId: i.id });
      window.location.assign(response.url);
    });

  const sync = (i: BillingInvoice) =>
    void perform(async () => {
      await billingRequest('sync', { invoiceId: i.id });
      await refreshData();
    }, 'Situação consultada no Mercado Pago.');

  // Surface and theme classes
  const panelClass = isLight
    ? 'rounded-2xl border border-slate-200 bg-white text-slate-900'
    : 'rounded-2xl border border-slate-800 bg-slate-900 text-slate-100';
  const mutedText = isLight ? 'text-slate-600' : 'text-slate-400';
  const inputClass = isLight
    ? 'w-full min-h-[42px] rounded-xl border border-slate-300 bg-white text-slate-900 px-3.5 py-2 text-sm outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-500/20'
    : 'w-full min-h-[42px] rounded-xl border border-slate-700 bg-slate-950/70 text-white px-3.5 py-2 text-sm outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20';
  const primaryBtn =
    'inline-flex items-center justify-center gap-2 min-h-[40px] rounded-xl bg-emerald-700 hover:bg-emerald-600 text-white px-4 py-2 font-semibold text-xs sm:text-sm whitespace-nowrap shrink-0 transition-colors disabled:opacity-50 cursor-pointer';
  const secondaryBtn = isLight
    ? 'inline-flex items-center justify-center gap-2 min-h-[40px] rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 px-3.5 py-2 font-semibold text-xs sm:text-sm whitespace-nowrap shrink-0 transition-colors disabled:opacity-50 cursor-pointer'
    : 'inline-flex items-center justify-center gap-2 min-h-[40px] rounded-xl border border-slate-700 bg-slate-800/70 hover:bg-slate-800 text-slate-100 px-3.5 py-2 font-semibold text-xs sm:text-sm whitespace-nowrap shrink-0 transition-colors disabled:opacity-50 cursor-pointer';

  const manager = Boolean(data && account?.role === 'coach' && data.access.allowed);
  const activeMonth = periodMode === 'month' ? selectedMonth : null;

  const {
    managedInvoices,
    membersById,
    availableMonths,
    monthStats,
    totalStats,
    activePeriodStats,
    monthlyBuckets,
    personSummaries,
    filteredInvoices,
    hasCoachMembers,
    mine,
    availableTargets,
  } = useMemo(() => {
    if (!data) {
      return {
        managedInvoices: [] as BillingInvoice[],
        membersById: new Map<string, BillingMembership>(),
        availableMonths: [today.slice(0, 7)],
        monthStats: computeBillingPeriodStats([], { month: selectedMonth, today }),
        totalStats: computeBillingPeriodStats([], { month: null, today }),
        activePeriodStats: computeBillingPeriodStats([], { month: selectedMonth, today }),
        monthlyBuckets: [],
        personSummaries: [],
        filteredInvoices: [],
        hasCoachMembers: false,
        mine: [] as BillingInvoice[],
        availableTargets: [] as BillingOverview['targets'],
      };
    }

    const ownIds = new Set(data.members.map((m) => m.id));
    const managed = data.invoices.filter((i) => ownIds.has(i.membership_id));
    const byId = new Map(data.members.map((m) => [m.id, m]));
    const monthsList = listAvailableBillingMonths(managed, today);

    const scopedMembersByType =
      subjectFilter === 'all'
        ? data.members
        : data.members.filter((m) => m.subject_type === subjectFilter);
    const scopedMemberIds = new Set(scopedMembersByType.map((m) => m.id));
    const scopedInvoices =
      subjectFilter === 'all'
        ? managed
        : managed.filter((i) => scopedMemberIds.has(i.membership_id));

    const mStats = computeBillingPeriodStats(scopedInvoices, { month: selectedMonth, today });
    const tStats = computeBillingPeriodStats(scopedInvoices, { month: null, today });
    const activeStats = periodMode === 'month' ? mStats : tStats;

    const buckets = buildMonthlyBillingBuckets(scopedInvoices, today);
    const query = normalizeBillingSearch(search);

    const people = buildPersonBillingSummaries(scopedMembersByType, scopedInvoices, {
      today,
      month: activeMonth,
    }).filter((p) => {
      if (!query) return true;
      return normalizeBillingSearch(p.membership.subject_name).includes(query);
    });

    const filtered = filterBillingInvoices(scopedInvoices, byId, {
      month: activeMonth,
      status: invoiceFilter,
      subjectType: subjectFilter,
      search,
      today,
    });

    return {
      managedInvoices: managed,
      membersById: byId,
      availableMonths: monthsList,
      monthStats: mStats,
      totalStats: tStats,
      activePeriodStats: activeStats,
      monthlyBuckets: buckets,
      personSummaries: people,
      filteredInvoices: filtered,
      hasCoachMembers: data.members.some((m) => m.subject_type === 'coach') || Boolean(account?.platform_admin),
      mine: data.self ? data.invoices.filter((i) => i.membership_id === data.self!.id) : [],
      availableTargets: data.targets.filter(
        (t) =>
          !data.members.some((m) =>
            t.type === 'athlete' ? m.athlete_id === t.id : m.coach_user_id === t.id
          )
      ),
    };
  }, [data, selectedMonth, periodMode, activeMonth, subjectFilter, search, invoiceFilter, today, account?.platform_admin]);

  const handleExportCsv = () => {
    const csv = buildBillingCsv(filteredInvoices, membersById, methodNames, today);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `financeiro-prorun-${activeMonth || 'total'}.csv`;
    anchor.click();
    URL.revokeObjectURL(url);
  };

  if (loading) {
    return (
      <div className="max-w-6xl mx-auto p-6 space-y-4">
        <div className={`h-12 w-64 rounded-xl animate-pulse ${isLight ? 'bg-slate-200' : 'bg-slate-800'}`} />
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {[0, 1, 2, 3].map((k) => (
            <div key={k} className={`h-28 rounded-2xl animate-pulse ${isLight ? 'bg-slate-200' : 'bg-slate-800'}`} />
          ))}
        </div>
      </div>
    );
  }

  if (!data) {
    return (
      <section className={`max-w-xl mx-auto p-6 mt-8 space-y-4 ${panelClass}`}>
        <p role="alert" className="text-sm font-medium text-red-500">
          {error || 'Não foi possível carregar os dados financeiros.'}
        </p>
        <button className={primaryBtn} onClick={() => void load()}>
          Tentar novamente
        </button>
      </section>
    );
  }

  const termsEditable = !editing || renewing;
  const planKind = isCycle ? 'periodization' : paymentSchedule === 'monthly' ? 'contract' : 'recurring';
  let preview: BillingInstallment[] = [];
  let previewError = '';
  if (editing !== undefined && amount) {
    try {
      preview = buildBillingSchedule({
        plan_kind: planKind,
        payment_schedule: paymentSchedule,
        months,
        first_due_date: due,
        contract_end: contractEnd,
        amount_cents: parseMoneyCents(amount),
      });
    } catch (e: any) {
      previewError = e.message;
    }
  }

  const currentTarget =
    editing?.athlete_id || data.targets.find((t) => `${t.type}:${t.id}` === target)?.id;
  const cyclePlan = currentTarget ? athletePlans[currentTarget] : null;
  const useCycleDates = () => {
    if (!cyclePlan?.startDate) return;
    setDue(cyclePlan.startDate);
    setContractEnd(
      cyclePlan.endDate ||
        getWorkoutDateString(cyclePlan.startDate, Math.max(0, (cyclePlan.weeks?.length || 1) - 1), 6)
    );
  };

  const renderInvoiceActions = (i: BillingInvoice, canManage: boolean) => (
    <div className="flex flex-wrap gap-2">
      {['pending', 'reversed'].includes(i.status) && (
        <>
          <button className={primaryBtn} disabled={busy} onClick={() => openCheckout(i)}>
            <CreditCard size={15} />
            {canManage ? 'Abrir pagamento online' : 'Pagar no Mercado Pago'}
          </button>
          {canManage && (
            <button
              className={secondaryBtn}
              disabled={busy}
              onClick={() => {
                setManual(i);
                setMethod('pix');
                setPaidDate(today);
                setNote('');
              }}
            >
              Registrar recebido
            </button>
          )}
        </>
      )}
      {i.provider_preference_id && (
        <button className={secondaryBtn} disabled={busy} onClick={() => sync(i)}>
          <RefreshCw size={15} />
          Consultar
        </button>
      )}
      {canManage && i.status === 'pending' && !i.provider_preference_id && (
        <button
          className={secondaryBtn}
          disabled={busy}
          onClick={() => {
            setCorrecting({ invoice: i, action: 'cancel' });
            setCorrectionReason('');
          }}
        >
          Cancelar
        </button>
      )}
      {canManage && i.status === 'paid' && i.paid_count === 1 && i.paid_method !== 'mercado_pago' && (
        <button
          className={secondaryBtn}
          disabled={busy}
          onClick={() => {
            setCorrecting({ invoice: i, action: 'reverse_manual' });
            setCorrectionReason('');
          }}
        >
          Corrigir
        </button>
      )}
      {i.status === 'paid' && (
        <button
          className={secondaryBtn}
          disabled={busy}
          onClick={() => void perform(() => downloadReceiptPdf(i))}
        >
          <Receipt size={15} />
          Recibo PDF
        </button>
      )}
    </div>
  );

  const renderInvoiceCards = (items: BillingInvoice[], canManage: boolean) =>
    items.length ? (
      <div className={`divide-y ${isLight ? 'divide-slate-200' : 'divide-slate-800'}`}>
        {items.map((i) => {
          const overdue = isInvoiceOverdue(i, today);
          const statusTxt = invoiceStatusLabel(i, today);
          const statusColor =
            i.status === 'paid'
              ? isLight
                ? 'text-emerald-700'
                : 'text-emerald-400'
              : overdue || i.status === 'reversed'
                ? isLight
                  ? 'text-red-700'
                  : 'text-red-400'
                : isLight
                  ? 'text-amber-700'
                  : 'text-amber-400';

          return (
            <article key={i.id} className="py-4 first:pt-0 last:pb-0 space-y-2.5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0 space-y-0.5">
                  <p className="font-semibold text-sm sm:text-base break-words">{i.subject_name}</p>
                  <p className={`text-xs tabular-nums ${mutedText}`}>
                    Período {formatBrDate(i.period_start)} a {formatBrDate(i.period_end)}
                    {(i.installment_count || 1) > 1 &&
                      ` · Parcela ${i.installment_number}/${i.installment_count}`}
                  </p>
                  <p className={`text-xs tabular-nums ${mutedText}`}>
                    Vencimento {formatBrDate(i.due_date)}
                    {i.paid_at &&
                      ` · Pago em ${formatBrDate(i.paid_at)} · ${methodNames[i.paid_method || ''] || 'Confirmado'}`}
                  </p>
                </div>
                <div className="text-right shrink-0">
                  <p className="font-bold text-base sm:text-lg tabular-nums">
                    {moneyBRL(i.amount_cents)}
                  </p>
                  <p className={`text-xs font-bold ${statusColor}`}>{statusTxt}</p>
                </div>
              </div>
              {i.paid_count > 1 && (
                <p role="alert" className="text-xs text-amber-600 dark:text-amber-300 font-semibold">
                  Mais de um pagamento confirmado nesta cobrança. Confira no Mercado Pago antes de ajustar.
                </p>
              )}
              {renderInvoiceActions(i, canManage)}
            </article>
          );
        })}
      </div>
    ) : (
      <p className={`text-sm py-4 ${mutedText}`}>Nenhuma cobrança encontrada com os filtros atuais.</p>
    );

  return (
    <main
      className={`max-w-6xl mx-auto px-4 sm:px-6 py-4 sm:py-6 space-y-6 pb-24 ${
        isLight ? 'text-slate-900' : 'text-slate-100'
      }`}
    >
      {/* Header */}
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-1">
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight">
            {manager ? 'Financeiro e Mensalidades' : 'Minha mensalidade'}
          </h1>
          <p className={`text-sm ${mutedText}`}>
            {manager
              ? 'Acompanhe recebimentos mensais, histórico total e situação por aluno ou treinador.'
              : 'Pagamento, recebimento e período de acesso.'}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {manager && (
            <button
              className={primaryBtn}
              disabled={busy || !availableTargets.length}
              onClick={() => startEdit(null)}
            >
              <Plus size={16} />
              Cadastrar mensalidade
            </button>
          )}
          {manager && (
            <button
              className={secondaryBtn}
              disabled={busy || !filteredInvoices.length}
              onClick={handleExportCsv}
            >
              <Download size={16} />
              Exportar CSV
            </button>
          )}
          <button className={secondaryBtn} disabled={busy} onClick={() => void load()}>
            <RefreshCw size={16} />
            Atualizar
          </button>
        </div>
      </header>

      {error && (
        <div
          role="alert"
          className={`rounded-2xl border p-4 text-sm font-medium ${
            isLight
              ? 'border-red-300 bg-red-50 text-red-800'
              : 'border-red-500/30 bg-red-500/10 text-red-300'
          }`}
        >
          {error}
        </div>
      )}

      {message && (
        <div
          role="status"
          className={`rounded-2xl border p-4 text-sm font-medium ${
            isLight
              ? 'border-emerald-300 bg-emerald-50 text-emerald-900'
              : 'border-emerald-500/30 bg-emerald-500/10 text-emerald-200'
          }`}
        >
          {message}
        </div>
      )}

      {/* Self / Student billing card */}
      {(!account?.platform_admin || data.self) && (
        <section className={`${panelClass} p-5 sm:p-6 space-y-4`}>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex gap-3 items-center">
              {data.access.allowed ? (
                <CheckCircle className="text-emerald-500 shrink-0" size={22} />
              ) : (
                <AlertCircle className="text-amber-500 shrink-0" size={22} />
              )}
              <div>
                <h2 className="font-bold text-lg">
                  {data.access.allowed ? 'Acesso liberado' : 'Acesso pendente'}
                </h2>
                <p className={`text-sm tabular-nums ${mutedText}`}>
                  {data.access.until
                    ? `Válido até ${formatBrDate(data.access.until)}${
                        data.access.reason === 'grace' ? ' · Período de tolerância' : ''
                      }`
                    : 'Sem cobrança de acesso ativada pelo responsável.'}
                </p>
              </div>
            </div>
            {data.self && (
              <div className="text-left sm:text-right text-sm tabular-nums">
                <p className="font-bold">
                  {moneyBRL(data.self.amount_cents)} ·{' '}
                  {data.self.plan_kind === 'periodization'
                    ? 'Por periodização'
                    : data.self.months === 1
                      ? 'Mensal'
                      : `${data.self.months} meses`}
                </p>
                {data.self.contract_end && (
                  <p className={`text-xs ${mutedText}`}>
                    Contrato: {formatBrDate(data.self.first_due_date)} a{' '}
                    {formatBrDate(data.self.contract_end)} ·{' '}
                    {data.self.payment_schedule === 'monthly'
                      ? 'Parcelas mensais'
                      : 'Pagamento integral'}
                  </p>
                )}
              </div>
            )}
          </div>
          {renderInvoiceCards(mine, false)}
          <p className={`text-xs ${mutedText}`}>
            Pagamento online libera o período após confirmação. Se pagou por fora, peça ao responsável para registrar o recebimento.
          </p>
        </section>
      )}

      <BillingExpiryCard expanded />

      {manager && (
        <>
          {/* 4 Summary KPI Cards */}
          <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
            <button
              type="button"
              onClick={() => {
                setPeriodMode('month');
                setInvoiceFilter('paid');
                setActiveTab('invoices');
              }}
              className={`${panelClass} p-4 sm:p-5 text-left transition-colors ${
                isLight ? 'hover:border-emerald-400' : 'hover:border-emerald-500/50'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className={`text-xs font-semibold ${mutedText}`}>
                  Recebido em {formatMonthLabel(selectedMonth, false)}
                </span>
                <Calendar size={16} className="text-emerald-500 shrink-0" />
              </div>
              <p className="mt-2 text-2xl font-bold tabular-nums">
                {moneyBRL(monthStats.receivedCents)}
              </p>
              <p className={`mt-1 text-xs tabular-nums ${mutedText}`}>
                {monthStats.paidCount}{' '}
                {monthStats.paidCount === 1 ? 'recebimento no mês' : 'recebimentos no mês'}
              </p>
            </button>

            <button
              type="button"
              onClick={() => {
                setPeriodMode('all');
                setInvoiceFilter('paid');
                setActiveTab('invoices');
              }}
              className={`${panelClass} p-4 sm:p-5 text-left transition-colors ${
                isLight ? 'hover:border-emerald-400' : 'hover:border-emerald-500/50'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className={`text-xs font-semibold ${mutedText}`}>Total recebido (geral)</span>
                <Wallet size={16} className="text-emerald-500 shrink-0" />
              </div>
              <p className="mt-2 text-2xl font-bold tabular-nums">
                {moneyBRL(totalStats.receivedCents)}
              </p>
              <p className={`mt-1 text-xs tabular-nums truncate ${mutedText}`}>
                {totalStats.methods.length
                  ? totalStats.methods
                      .slice(0, 2)
                      .map((m) => `${methodNames[m.method] || m.method}: ${moneyBRL(m.amountCents)}`)
                      .join(' · ')
                  : `${totalStats.paidCount} recebimentos no histórico`}
              </p>
            </button>

            <button
              type="button"
              onClick={() => {
                setInvoiceFilter('pending');
                setActiveTab('invoices');
              }}
              className={`${panelClass} p-4 sm:p-5 text-left transition-colors ${
                isLight ? 'hover:border-amber-400' : 'hover:border-amber-500/50'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className={`text-xs font-semibold ${mutedText}`}>
                  A receber ({periodMode === 'month' ? formatMonthLabel(selectedMonth, false) : 'total'})
                </span>
                <Clock size={16} className="text-amber-500 shrink-0" />
              </div>
              <p className="mt-2 text-2xl font-bold tabular-nums">
                {moneyBRL(activePeriodStats.pendingCents)}
              </p>
              <p className={`mt-1 text-xs tabular-nums ${mutedText}`}>
                {activePeriodStats.pendingCount}{' '}
                {activePeriodStats.pendingCount === 1 ? 'cobrança em aberto' : 'cobranças em aberto'}
              </p>
            </button>

            <button
              type="button"
              onClick={() => {
                setPeriodMode('all');
                setInvoiceFilter('overdue');
                setActiveTab('invoices');
              }}
              className={`${panelClass} p-4 sm:p-5 text-left transition-colors ${
                totalStats.overdueCents > 0
                  ? isLight
                    ? 'border-red-300 hover:border-red-400'
                    : 'border-red-500/40 hover:border-red-400'
                  : isLight
                    ? 'hover:border-slate-300'
                    : 'hover:border-slate-700'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className={`text-xs font-semibold ${mutedText}`}>Vencido / Em atraso</span>
                <AlertCircle
                  size={16}
                  className={totalStats.overdueCents > 0 ? 'text-red-500 shrink-0' : `${mutedText} shrink-0`}
                />
              </div>
              <p
                className={`mt-2 text-2xl font-bold tabular-nums ${
                  totalStats.overdueCents > 0
                    ? isLight
                      ? 'text-red-700'
                      : 'text-red-400'
                    : ''
                }`}
              >
                {moneyBRL(totalStats.overdueCents)}
              </p>
              <p className={`mt-1 text-xs tabular-nums ${mutedText}`}>
                {totalStats.overdueCount}{' '}
                {totalStats.overdueCount === 1 ? 'cobrança vencida no total' : 'cobranças vencidas no total'}
              </p>
            </button>
          </section>

          {/* Create / Edit Membership Form */}
          {editing !== undefined && (
            <form
              id="membership-form"
              className={`${panelClass} p-5 sm:p-6 space-y-4 ${
                isLight ? 'border-emerald-300' : 'border-emerald-500/40'
              }`}
              onSubmit={(e) => {
                e.preventDefault();
                if (previewError) return;
                void perform(async () => {
                  const t = availableTargets.find((item) => `${item.type}:${item.id}` === target);
                  await billingRequest('save', {
                    id: editing?.id,
                    newTerm: renewing,
                    subjectType: t?.type,
                    subjectId: t?.id,
                    amountCents: parseMoneyCents(amount),
                    months,
                    firstDueDate: due,
                    enabled,
                    graceDays: grace,
                    complimentaryUntil: courtesy || null,
                    planKind,
                    paymentSchedule,
                    contractEnd: isCycle ? contractEnd : null,
                    cycleLabel,
                  });
                  setEditing(undefined);
                }, renewing ? 'Novo período cadastrado. O histórico anterior foi preservado.' : 'Plano salvo. O histórico de pagamentos foi preservado.');
              }}
            >
              <div className="flex items-center justify-between gap-3">
                <h2 className="font-bold text-lg">
                  {editing ? `${renewing ? 'Novo período' : 'Editar plano'} · ${editing.subject_name}` : 'Cadastrar mensalidade'}
                </h2>
                <button
                  type="button"
                  className={secondaryBtn}
                  disabled={busy}
                  onClick={() => setEditing(undefined)}
                >
                  <X size={16} />
                  Fechar
                </button>
              </div>

              {!editing && (
                <label className="block text-sm font-medium">
                  Aluno ou treinador
                  <select
                    required
                    className={`${inputClass} mt-1`}
                    value={target}
                    onChange={(e) => setTarget(e.target.value)}
                  >
                    <option value="">Selecione</option>
                    {availableTargets.map((t) => (
                      <option key={`${t.type}:${t.id}`} value={`${t.type}:${t.id}`}>
                        {t.name} · {t.type === 'athlete' ? 'Aluno' : 'Treinador'}
                      </option>
                    ))}
                  </select>
                </label>
              )}

              <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
                <label className="block text-sm font-medium">
                  Duração do plano
                  <select
                    disabled={!termsEditable}
                    className={`${inputClass} mt-1`}
                    value={isCycle ? 'cycle' : String(months)}
                    onChange={(e) => {
                      setIsCycle(e.target.value === 'cycle');
                      if (e.target.value !== 'cycle') setMonths(Number(e.target.value));
                      if (e.target.value === '1') setPaymentSchedule('full');
                    }}
                  >
                    <option value="1">Mensal</option>
                    <option value="3">Trimestral</option>
                    <option value="6">Semestral</option>
                    <option value="12">Anual</option>
                    <option value="cycle">Por periodização (datas definidas)</option>
                  </select>
                </label>

                <label className="block text-sm font-medium">
                  Forma de cobrança
                  <select
                    disabled={!termsEditable}
                    className={`${inputClass} mt-1`}
                    value={paymentSchedule}
                    onChange={(e) => setPaymentSchedule(e.target.value as 'full' | 'monthly')}
                  >
                    <option value="full">Integral pelo período</option>
                    <option value="monthly" disabled={!isCycle && months === 1}>
                      Dividir em parcelas mensais
                    </option>
                  </select>
                </label>

                <label className="block text-sm font-medium">
                  Valor total do plano (R$)
                  <input
                    required
                    disabled={!!editing && !renewing && editing.plan_kind !== 'recurring'}
                    inputMode="decimal"
                    placeholder="Ex.: 250,00"
                    className={`${inputClass} mt-1`}
                    value={amount}
                    onChange={(e) => setAmount(e.target.value)}
                  />
                </label>

                <label className="block text-sm font-medium">
                  Início e primeiro vencimento
                  <input
                    type="date"
                    required
                    disabled={!termsEditable}
                    className={`${inputClass} mt-1`}
                    value={due}
                    onChange={(e) => setDue(e.target.value)}
                  />
                </label>

                {isCycle && (
                  <>
                    <label className="block text-sm font-medium">
                      Término da periodização contratada
                      <input
                        type="date"
                        required
                        min={due}
                        disabled={!termsEditable}
                        className={`${inputClass} mt-1`}
                        value={contractEnd}
                        onChange={(e) => setContractEnd(e.target.value)}
                      />
                    </label>
                    <label className="block text-sm font-medium">
                      Nome do ciclo (opcional)
                      <input
                        maxLength={120}
                        disabled={!termsEditable}
                        className={`${inputClass} mt-1`}
                        value={cycleLabel}
                        onChange={(e) => setCycleLabel(e.target.value)}
                        placeholder="Ex.: Preparação 10 km"
                      />
                    </label>
                  </>
                )}

                <label className="block text-sm font-medium">
                  Tolerância após vencimento (dias)
                  <input
                    type="number"
                    min="0"
                    max="30"
                    required
                    className={`${inputClass} mt-1`}
                    value={grace}
                    onChange={(e) => setGrace(Number(e.target.value))}
                  />
                </label>

                <label className="block text-sm font-medium">
                  Cortesia até (opcional)
                  <input
                    type="date"
                    className={`${inputClass} mt-1`}
                    value={courtesy}
                    onChange={(e) => setCourtesy(e.target.value)}
                  />
                </label>
              </div>

              {isCycle && termsEditable && cyclePlan?.startDate && (
                <button type="button" className={secondaryBtn} onClick={useCycleDates}>
                  Usar datas da periodização atual
                </button>
              )}

              {previewError && (
                <p role="alert" className="text-sm text-amber-600 dark:text-amber-300 font-medium">
                  {previewError}
                </p>
              )}

              {!!preview.length && (
                <div
                  className={`rounded-xl p-3.5 text-xs space-y-1.5 tabular-nums ${
                    isLight ? 'bg-emerald-50 text-emerald-950' : 'bg-emerald-500/10 text-emerald-200'
                  }`}
                >
                  <p className="font-bold">
                    Validade: {formatBrDate(preview[0].period_start)} a{' '}
                    {formatBrDate(preview[preview.length - 1].period_end)} · Total{' '}
                    {moneyBRL(preview.reduce((sum, p) => sum + p.amount_cents, 0))}
                  </p>
                  <div className="max-h-40 overflow-y-auto space-y-0.5">
                    {preview.map((p) => (
                      <p key={p.period_start}>
                        {p.installment_number}/{p.installment_count} · {moneyBRL(p.amount_cents)} · vence{' '}
                        {formatBrDate(p.due_date)} · acesso {formatBrDate(p.period_start)} a{' '}
                        {formatBrDate(p.period_end)}
                      </p>
                    ))}
                  </div>
                </div>
              )}

              <label className="flex items-start gap-3 text-sm">
                <input
                  type="checkbox"
                  className="mt-1"
                  checked={enabled}
                  onChange={(e) => setEnabled(e.target.checked)}
                />
                <span>Exigir período pago para acessar o aplicativo</span>
              </label>

              {enabled && (
                <p className="text-xs text-amber-600 dark:text-amber-300">
                  Sem período pago válido ou cortesia, o acesso fica restrito à tela de mensalidade após o fim da tolerância.
                </p>
              )}

              <div className="flex flex-wrap gap-2">
                <button className={primaryBtn} disabled={busy || !!previewError}>
                  Salvar plano
                </button>
                <button
                  type="button"
                  className={secondaryBtn}
                  disabled={busy}
                  onClick={() => setEditing(undefined)}
                >
                  Cancelar
                </button>
              </div>
            </form>
          )}

          {/* Manual Receipt Form */}
          {manual && (
            <section
              id="manual-receipt"
              role="region"
              aria-label="Registrar recebimento"
              className={`${panelClass} p-5 sm:p-6 ${
                isLight ? 'border-emerald-500' : 'border-emerald-500/60'
              }`}
            >
              <form
                className="space-y-4"
                onSubmit={(e) => {
                  e.preventDefault();
                  void perform(async () => {
                    await billingRequest('manual', {
                      invoiceId: manual.id,
                      method,
                      note,
                      paidDate,
                    });
                    setManual(null);
                    await refreshData();
                  }, 'Recebimento registrado e período de acesso atualizado.');
                }}
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h2 className="font-bold text-lg">Registrar recebimento por fora</h2>
                    <p className={`text-sm tabular-nums ${mutedText}`}>
                      {manual.subject_name} · {moneyBRL(manual.amount_cents)} · Período{' '}
                      {formatBrDate(manual.period_start)} a {formatBrDate(manual.period_end)}
                    </p>
                  </div>
                  <button
                    type="button"
                    className={secondaryBtn}
                    onClick={() => setManual(null)}
                  >
                    <X size={16} />
                    Fechar
                  </button>
                </div>

                <div className="grid sm:grid-cols-3 gap-3.5">
                  <label className="block text-sm font-medium">
                    Forma de pagamento
                    <select
                      className={`${inputClass} mt-1`}
                      value={method}
                      onChange={(e) => setMethod(e.target.value)}
                    >
                      {Object.entries(methodNames)
                        .filter(([key]) => key !== 'mercado_pago')
                        .map(([key, label]) => (
                          <option key={key} value={key}>
                            {label}
                          </option>
                        ))}
                    </select>
                  </label>
                  <label className="block text-sm font-medium">
                    Data do recebimento
                    <input
                      type="date"
                      required
                      max={today}
                      className={`${inputClass} mt-1`}
                      value={paidDate}
                      onChange={(e) => setPaidDate(e.target.value)}
                    />
                  </label>
                  <label className="block text-sm font-medium">
                    Observação (opcional)
                    <input
                      maxLength={500}
                      className={`${inputClass} mt-1`}
                      value={note}
                      onChange={(e) => setNote(e.target.value)}
                      placeholder="Ex.: Comprovante WhatsApp"
                    />
                  </label>
                </div>

                <label className="flex items-start gap-3 text-sm">
                  <input required type="checkbox" className="mt-1" />
                  <span>Confirmo o recebimento integral de {moneyBRL(manual.amount_cents)}.</span>
                </label>

                <div className="flex flex-wrap gap-2">
                  <button className={primaryBtn} disabled={busy}>
                    Confirmar recebimento
                  </button>
                  <button
                    type="button"
                    className={secondaryBtn}
                    disabled={busy}
                    onClick={() => setManual(null)}
                  >
                    Cancelar
                  </button>
                </div>
              </form>
            </section>
          )}

          {/* Cancellation / Reversal Reason Modal (replaces window.prompt) */}
          {correcting && (
            <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
              <form
                className={`${panelClass} w-full max-w-md p-5 sm:p-6 space-y-4`}
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!correctionReason.trim()) return;
                  const targetAction = correcting.action;
                  const targetId = correcting.invoice.id;
                  const reason = correctionReason.trim();
                  setCorrecting(null);
                  void perform(async () => {
                    await billingRequest(targetAction, { invoiceId: targetId, note: reason });
                    await refreshData();
                  }, 'Correção registrada no histórico.');
                }}
              >
                <h2 className="font-bold text-lg">
                  {correcting.action === 'cancel'
                    ? 'Cancelar cobrança'
                    : 'Corrigir recebimento manual'}
                </h2>
                <p className={`text-sm ${mutedText}`}>
                  {correcting.invoice.subject_name} · {moneyBRL(correcting.invoice.amount_cents)} ·{' '}
                  {correcting.action === 'cancel'
                    ? 'Informe o motivo do cancelamento desta cobrança.'
                    : 'Informe o motivo da correção (o período de acesso será recalculado).'}
                </p>
                <label className="block text-sm font-medium">
                  Motivo
                  <input
                    required
                    maxLength={500}
                    autoFocus
                    className={`${inputClass} mt-1`}
                    value={correctionReason}
                    onChange={(e) => setCorrectionReason(e.target.value)}
                    placeholder="Descreva o motivo..."
                  />
                </label>
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    className={secondaryBtn}
                    disabled={busy}
                    onClick={() => setCorrecting(null)}
                  >
                    Voltar
                  </button>
                  <button className={primaryBtn} disabled={busy || !correctionReason.trim()}>
                    Confirmar
                  </button>
                </div>
              </form>
            </div>
          )}

          {/* Unified Navigation & Filter Bar */}
          <section className={`${panelClass} p-4 sm:p-5 space-y-4`}>
            {/* Top row: View Tabs + Period Mode */}
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div
                className={`inline-flex flex-wrap items-center gap-1 p-1 rounded-xl ${
                  isLight ? 'bg-slate-100' : 'bg-slate-950/70'
                }`}
              >
                {[
                  { id: 'people', label: `Por aluno / treinador (${personSummaries.length})` },
                  { id: 'monthly', label: 'Resumo mensal' },
                  { id: 'invoices', label: `Cobranças (${filteredInvoices.length})` },
                  {
                    id: 'gateway',
                    label: data.connection ? 'Mercado Pago · Conectado' : 'Mercado Pago',
                  },
                ].map((tab) => {
                  const active = activeTab === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setActiveTab(tab.id as ManagerTab)}
                      className={`min-h-[38px] px-3.5 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                        active
                          ? isLight
                            ? 'bg-white text-slate-900 shadow-sm'
                            : 'bg-emerald-600 text-white'
                          : isLight
                            ? 'text-slate-600 hover:text-slate-900'
                            : 'text-slate-300 hover:text-white'
                      }`}
                    >
                      {tab.label}
                    </button>
                  );
                })}
              </div>

              {activeTab !== 'gateway' && activeTab !== 'monthly' && (
                <div className="flex flex-wrap items-center gap-2">
                  <div
                    className={`inline-flex items-center gap-1 p-1 rounded-xl ${
                      isLight ? 'bg-slate-100' : 'bg-slate-950/70'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => setPeriodMode('month')}
                      className={`min-h-[36px] px-3 py-1 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer ${
                        periodMode === 'month'
                          ? isLight
                            ? 'bg-white text-slate-900 shadow-sm'
                            : 'bg-slate-800 text-white'
                          : mutedText
                      }`}
                    >
                      Mensal
                    </button>
                    <button
                      type="button"
                      onClick={() => setPeriodMode('all')}
                      className={`min-h-[36px] px-3 py-1 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer ${
                        periodMode === 'all'
                          ? isLight
                            ? 'bg-white text-slate-900 shadow-sm'
                            : 'bg-slate-800 text-white'
                          : mutedText
                      }`}
                    >
                      Total (Histórico)
                    </button>
                  </div>

                  {periodMode === 'month' && (
                    <div className="inline-flex items-center gap-1">
                      <button
                        type="button"
                        aria-label="Mês anterior"
                        className={`${secondaryBtn} px-2.5`}
                        onClick={() => setSelectedMonth((m) => shiftMonthKey(m, -1))}
                      >
                        <ChevronLeft size={16} />
                      </button>
                      <select
                        aria-label="Selecionar mês"
                        className={`${inputClass} w-auto min-w-[155px]`}
                        value={selectedMonth}
                        onChange={(e) => setSelectedMonth(e.target.value)}
                      >
                        {Array.from(new Set([selectedMonth, ...availableMonths]))
                          .sort((a, b) => b.localeCompare(a))
                          .map((m) => (
                            <option key={m} value={m}>
                              {formatMonthLabel(m, true)}
                            </option>
                          ))}
                      </select>
                      <button
                        type="button"
                        aria-label="Próximo mês"
                        className={`${secondaryBtn} px-2.5`}
                        onClick={() => setSelectedMonth((m) => shiftMonthKey(m, 1))}
                      >
                        <ChevronRight size={16} />
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Search & Secondary Filters */}
            {activeTab !== 'gateway' && (
              <div className="flex flex-wrap items-center gap-3">
                {activeTab !== 'monthly' && (
                  <div className="relative flex-1 min-w-[220px]">
                    <Search
                      size={16}
                      className={`absolute left-3.5 top-1/2 -translate-y-1/2 ${mutedText}`}
                    />
                    <input
                      type="text"
                      value={search}
                      onChange={(e) => setSearch(e.target.value)}
                      placeholder="Buscar aluno ou treinador..."
                      className={`${inputClass} pl-10`}
                    />
                  </div>
                )}

                {hasCoachMembers && (
                  <div
                    className={`inline-flex items-center gap-1 p-1 rounded-xl ${
                      isLight ? 'bg-slate-100' : 'bg-slate-950/70'
                    }`}
                  >
                    {[
                      { id: 'all', label: 'Todos' },
                      { id: 'athlete', label: 'Alunos' },
                      { id: 'coach', label: 'Treinadores' },
                    ].map((s) => (
                      <button
                        key={s.id}
                        type="button"
                        onClick={() => setSubjectFilter(s.id as BillingSubjectFilter)}
                        className={`min-h-[36px] px-3 py-1 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer ${
                          subjectFilter === s.id
                            ? isLight
                              ? 'bg-white text-slate-900 shadow-sm'
                              : 'bg-slate-800 text-white'
                            : mutedText
                        }`}
                      >
                        {s.label}
                      </button>
                    ))}
                  </div>
                )}

                {activeTab === 'invoices' && (
                  <select
                    aria-label="Filtrar por situação"
                    className={`${inputClass} w-auto min-w-[180px]`}
                    value={invoiceFilter}
                    onChange={(e) => setInvoiceFilter(e.target.value as BillingInvoiceFilter)}
                  >
                    <option value="all">Todas as situações</option>
                    <option value="overdue">Somente vencidas</option>
                    <option value="pending">Pendentes / Em aberto</option>
                    <option value="paid">Pagas</option>
                    <option value="reversed">Estornadas</option>
                  </select>
                )}
              </div>
            )}
          </section>

          {/* TAB 1: POR ALUNO / TREINADOR */}
          {activeTab === 'people' && (
            <section className={`${panelClass} overflow-hidden`}>
              {personSummaries.length ? (
                <div className={`divide-y ${isLight ? 'divide-slate-200' : 'divide-slate-800'}`}>
                  {personSummaries.map((p) => {
                    const m = p.membership;
                    const expanded = Boolean(expandedMemberIds[m.id]);
                    const accessText = !m.enabled
                      ? 'Acesso sem bloqueio financeiro'
                      : p.entitlement.allowed
                        ? `Liberado até ${formatBrDate(p.entitlement.until)}`
                        : 'Aguardando pagamento';

                    return (
                      <div key={m.id} className="p-4 sm:p-5 space-y-3">
                        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                          {/* Person & Plan */}
                          <div className="min-w-0 space-y-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <h3 className="font-bold text-base break-words">{m.subject_name}</h3>
                              <span className={`text-xs ${mutedText}`}>
                                · {m.subject_type === 'athlete' ? 'Aluno' : 'Treinador'}
                              </span>
                            </div>
                            <p className={`text-xs tabular-nums ${mutedText}`}>
                              {moneyBRL(m.amount_cents)} ·{' '}
                              {m.plan_kind === 'periodization'
                                ? 'Por periodização'
                                : m.months === 1
                                  ? 'Mensal'
                                  : `${m.months} meses`}
                              {m.payment_schedule === 'monthly' ? ' · Parcelas mensais' : ' · Integral'}
                              {m.contract_end
                                ? ` · Contrato ${formatBrDate(m.first_due_date)} a ${formatBrDate(m.contract_end)}`
                                : ''}
                              {m.cycle_label ? ` · ${m.cycle_label}` : ''}
                            </p>
                            <p
                              className={`text-xs font-semibold flex items-center gap-1.5 ${
                                !m.enabled
                                  ? mutedText
                                  : p.entitlement.allowed
                                    ? isLight
                                      ? 'text-emerald-700'
                                      : 'text-emerald-400'
                                    : isLight
                                      ? 'text-amber-700'
                                      : 'text-amber-400'
                              }`}
                            >
                              {!m.enabled ? (
                                <Users size={13} />
                              ) : p.entitlement.allowed ? (
                                <CheckCircle size={13} />
                              ) : (
                                <AlertCircle size={13} />
                              )}
                              <span>{accessText}</span>
                            </p>
                          </div>

                          {/* Financial totals for this person */}
                          <div className="grid grid-cols-3 gap-4 sm:gap-6 text-left lg:text-right shrink-0 tabular-nums">
                            <div>
                              <p className={`text-[11px] font-medium ${mutedText}`}>
                                Recebido ({periodMode === 'month' ? formatMonthLabel(selectedMonth, false) : 'total'})
                              </p>
                              <p
                                className={`text-sm sm:text-base font-bold ${
                                  p.receivedCents > 0
                                    ? isLight
                                      ? 'text-emerald-700'
                                      : 'text-emerald-400'
                                    : ''
                                }`}
                              >
                                {moneyBRL(p.receivedCents)}
                              </p>
                            </div>
                            <div>
                              <p className={`text-[11px] font-medium ${mutedText}`}>A receber</p>
                              <p className="text-sm sm:text-base font-bold">
                                {moneyBRL(p.pendingCents)}
                              </p>
                            </div>
                            <div>
                              <p className={`text-[11px] font-medium ${mutedText}`}>Vencido</p>
                              <p
                                className={`text-sm sm:text-base font-bold ${
                                  p.overdueCents > 0
                                    ? isLight
                                      ? 'text-red-700'
                                      : 'text-red-400'
                                    : mutedText
                                }`}
                              >
                                {moneyBRL(p.overdueCents)}
                              </p>
                            </div>
                          </div>
                        </div>

                        {/* Actions row */}
                        <div className="flex flex-wrap items-center gap-2 pt-1">
                          {p.nextPendingInvoice && (
                            <button
                              type="button"
                              className={primaryBtn}
                              disabled={busy}
                              onClick={() => {
                                setManual(p.nextPendingInvoice);
                                setMethod('pix');
                                setPaidDate(today);
                                setNote('');
                              }}
                            >
                              Registrar pago ({moneyBRL(p.nextPendingInvoice.amount_cents)})
                            </button>
                          )}
                          <button
                            type="button"
                            className={secondaryBtn}
                            onClick={() =>
                              setExpandedMemberIds((prev) => ({ ...prev, [m.id]: !expanded }))
                            }
                          >
                            {expanded ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
                            Cobranças ({p.invoices.length})
                          </button>
                          <button
                            type="button"
                            className={secondaryBtn}
                            disabled={busy}
                            onClick={() => startEdit(m)}
                          >
                            Editar / Liberar
                          </button>
                          <button
                            type="button"
                            className={secondaryBtn}
                            disabled={busy}
                            onClick={() => startEdit(m, true)}
                          >
                            Novo período
                          </button>
                          <button
                            type="button"
                            className={secondaryBtn}
                            disabled={busy}
                            onClick={() =>
                              void perform(async () => {
                                await billingRequest('issue', { membershipId: m.id });
                              }, 'Cobrança disponível no histórico.')
                            }
                          >
                            {m.plan_kind && m.plan_kind !== 'recurring'
                              ? 'Conferir parcelas'
                              : 'Gerar próxima cobrança'}
                          </button>
                        </div>

                        {expanded && (
                          <div
                            className={`mt-3 pt-3 border-t ${
                              isLight ? 'border-slate-200' : 'border-slate-800'
                            }`}
                          >
                            {renderInvoiceCards(p.invoices, true)}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              ) : (
                <div className="p-8 text-center space-y-3">
                  <p className={`text-sm ${mutedText}`}>
                    {data.members.length
                      ? 'Nenhum aluno ou treinador corresponde ao filtro informado.'
                      : 'Nenhuma mensalidade cadastrada ainda. Os acessos atuais continuam liberados.'}
                  </p>
                  {!data.members.length && availableTargets.length > 0 && (
                    <button className={primaryBtn} onClick={() => startEdit(null)}>
                      <Plus size={16} />
                      Cadastrar primeira mensalidade
                    </button>
                  )}
                </div>
              )}
            </section>
          )}

          {/* TAB 2: RESUMO MENSAL */}
          {activeTab === 'monthly' && (
            <div className="space-y-4">
              {/* Payment methods summary for current filter */}
              <section className={`${panelClass} p-5 space-y-3`}>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="font-bold text-base">
                    Recebimentos por forma de pagamento (Histórico total)
                  </h2>
                  <span className={`text-sm font-bold tabular-nums`}>
                    Total: {moneyBRL(totalStats.receivedCents)}
                  </span>
                </div>
                {totalStats.methods.length ? (
                  <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
                    {totalStats.methods.map((item) => (
                      <div
                        key={item.method}
                        className={`rounded-xl p-3 border ${
                          isLight ? 'border-slate-200 bg-slate-50/70' : 'border-slate-800 bg-slate-950/50'
                        }`}
                      >
                        <p className={`text-xs font-medium ${mutedText}`}>
                          {methodNames[item.method] || item.method}
                        </p>
                        <p className="text-base font-bold tabular-nums mt-0.5">
                          {moneyBRL(item.amountCents)}
                        </p>
                        <p className={`text-[11px] tabular-nums ${mutedText}`}>
                          {item.count} {item.count === 1 ? 'pagamento' : 'pagamentos'}
                        </p>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className={`text-sm ${mutedText}`}>Ainda não há recebimentos registrados.</p>
                )}
              </section>

              {/* Month-by-Month Ledger */}
              <section className={`${panelClass} overflow-hidden`}>
                <div className="p-4 sm:p-5 border-b border-slate-200 dark:border-slate-800">
                  <h2 className="font-bold text-base">Comparativo mês a mês</h2>
                  <p className={`text-xs mt-0.5 ${mutedText}`}>
                    Clique em um mês para visualizar os lançamentos detalhados daquele período.
                  </p>
                </div>

                {/* Desktop Table */}
                <div className="hidden md:block overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead
                      className={`text-xs uppercase tracking-wider ${
                        isLight ? 'bg-slate-50 text-slate-600' : 'bg-slate-950/60 text-slate-400'
                      }`}
                    >
                      <tr>
                        <th className="text-left font-semibold px-5 py-3">Mês</th>
                        <th className="text-right font-semibold px-4 py-3">Recebido</th>
                        <th className="text-right font-semibold px-4 py-3">A receber</th>
                        <th className="text-right font-semibold px-4 py-3">Vencido</th>
                        <th className="text-right font-semibold px-4 py-3">Pagamentos</th>
                        <th className="text-right font-semibold px-5 py-3">Ação</th>
                      </tr>
                    </thead>
                    <tbody className={`divide-y ${isLight ? 'divide-slate-200' : 'divide-slate-800'}`}>
                      {monthlyBuckets.map((b) => (
                        <tr
                          key={b.month}
                          className={isLight ? 'hover:bg-slate-50/80' : 'hover:bg-slate-800/40'}
                        >
                          <td className="px-5 py-3.5 font-semibold">{b.label}</td>
                          <td
                            className={`px-4 py-3.5 text-right font-bold tabular-nums ${
                              b.receivedCents > 0
                                ? isLight
                                  ? 'text-emerald-700'
                                  : 'text-emerald-400'
                                : ''
                            }`}
                          >
                            {moneyBRL(b.receivedCents)}
                          </td>
                          <td className="px-4 py-3.5 text-right font-semibold tabular-nums">
                            {moneyBRL(b.pendingCents)}
                          </td>
                          <td
                            className={`px-4 py-3.5 text-right font-semibold tabular-nums ${
                              b.overdueCents > 0
                                ? isLight
                                  ? 'text-red-700'
                                  : 'text-red-400'
                                : mutedText
                            }`}
                          >
                            {moneyBRL(b.overdueCents)}
                          </td>
                          <td className={`px-4 py-3.5 text-right tabular-nums ${mutedText}`}>
                            {b.paidCount}
                          </td>
                          <td className="px-5 py-3.5 text-right">
                            <button
                              type="button"
                              className={secondaryBtn}
                              onClick={() => {
                                setSelectedMonth(b.month);
                                setPeriodMode('month');
                                setInvoiceFilter('all');
                                setActiveTab('invoices');
                              }}
                            >
                              Ver mês
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {/* Mobile Cards */}
                <div className={`md:hidden divide-y ${isLight ? 'divide-slate-200' : 'divide-slate-800'}`}>
                  {monthlyBuckets.map((b) => (
                    <div key={b.month} className="p-4 space-y-2.5">
                      <div className="flex items-center justify-between">
                        <p className="font-bold">{b.label}</p>
                        <button
                          type="button"
                          className={secondaryBtn}
                          onClick={() => {
                            setSelectedMonth(b.month);
                            setPeriodMode('month');
                            setInvoiceFilter('all');
                            setActiveTab('invoices');
                          }}
                        >
                          Ver mês
                        </button>
                      </div>
                      <div className="grid grid-cols-3 gap-2 text-xs tabular-nums">
                        <div>
                          <p className={mutedText}>Recebido</p>
                          <p className="font-bold text-emerald-600 dark:text-emerald-400">
                            {moneyBRL(b.receivedCents)}
                          </p>
                        </div>
                        <div>
                          <p className={mutedText}>A receber</p>
                          <p className="font-bold">{moneyBRL(b.pendingCents)}</p>
                        </div>
                        <div>
                          <p className={mutedText}>Vencido</p>
                          <p
                            className={`font-bold ${
                              b.overdueCents > 0 ? 'text-red-600 dark:text-red-400' : mutedText
                            }`}
                          >
                            {moneyBRL(b.overdueCents)}
                          </p>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            </div>
          )}

          {/* TAB 3: COBRANÇAS (LANÇAMENTOS) */}
          {activeTab === 'invoices' && (
            <section className={`${panelClass} overflow-hidden`}>
              {/* Desktop Table */}
              <div className="hidden md:block overflow-x-auto">
                {filteredInvoices.length ? (
                  <table className="w-full text-sm">
                    <thead
                      className={`text-xs uppercase tracking-wider ${
                        isLight ? 'bg-slate-50 text-slate-600' : 'bg-slate-950/60 text-slate-400'
                      }`}
                    >
                      <tr>
                        <th className="text-left font-semibold px-5 py-3">Aluno / Treinador</th>
                        <th className="text-left font-semibold px-3 py-3">Período</th>
                        <th className="text-right font-semibold px-3 py-3">Vencimento</th>
                        <th className="text-right font-semibold px-3 py-3">Valor</th>
                        <th className="text-left font-semibold px-3 py-3">Situação</th>
                        <th className="text-right font-semibold px-5 py-3">Ações</th>
                      </tr>
                    </thead>
                    <tbody className={`divide-y ${isLight ? 'divide-slate-200' : 'divide-slate-800'}`}>
                      {filteredInvoices.map((i) => {
                        const member = membersById.get(i.membership_id);
                        const overdue = isInvoiceOverdue(i, today);
                        const statusTxt = invoiceStatusLabel(i, today);
                        return (
                          <tr
                            key={i.id}
                            className={isLight ? 'hover:bg-slate-50/80' : 'hover:bg-slate-800/40'}
                          >
                            <td className="px-5 py-3.5">
                              <p className="font-semibold">{i.subject_name}</p>
                              <p className={`text-xs ${mutedText}`}>
                                {member?.subject_type === 'coach' ? 'Treinador' : 'Aluno'}
                                {(i.installment_count || 1) > 1
                                  ? ` · Parcela ${i.installment_number}/${i.installment_count}`
                                  : ''}
                              </p>
                            </td>
                            <td className={`px-3 py-3.5 text-xs tabular-nums ${mutedText}`}>
                              {formatBrDate(i.period_start)} a {formatBrDate(i.period_end)}
                            </td>
                            <td className="px-3 py-3.5 text-right text-xs tabular-nums">
                              <p>{formatBrDate(i.due_date)}</p>
                              {i.paid_at && (
                                <p className={mutedText}>Pago {formatBrDate(i.paid_at)}</p>
                              )}
                            </td>
                            <td className="px-3 py-3.5 text-right font-bold tabular-nums">
                              {moneyBRL(i.amount_cents)}
                            </td>
                            <td className="px-3 py-3.5">
                              <p
                                className={`text-xs font-bold ${
                                  i.status === 'paid'
                                    ? isLight
                                      ? 'text-emerald-700'
                                      : 'text-emerald-400'
                                    : overdue || i.status === 'reversed'
                                      ? isLight
                                        ? 'text-red-700'
                                        : 'text-red-400'
                                      : isLight
                                        ? 'text-amber-700'
                                        : 'text-amber-400'
                                }`}
                              >
                                {statusTxt}
                              </p>
                              {i.paid_method && (
                                <p className={`text-[11px] ${mutedText}`}>
                                  {methodNames[i.paid_method] || i.paid_method}
                                </p>
                              )}
                            </td>
                            <td className="px-5 py-3.5">
                              <div className="flex justify-end">{renderInvoiceActions(i, true)}</div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                ) : (
                  <p className={`p-8 text-center text-sm ${mutedText}`}>
                    Nenhuma cobrança encontrada neste filtro.
                  </p>
                )}
              </div>

              {/* Mobile Cards */}
              <div className="md:hidden p-4">{renderInvoiceCards(filteredInvoices, true)}</div>
            </section>
          )}

          {/* TAB 4: MERCADO PAGO / RECEBIMENTOS ONLINE */}
          {activeTab === 'gateway' && (
            <section className={`${panelClass} p-5 sm:p-6 space-y-4`}>
              <div className="flex flex-wrap justify-between items-center gap-3">
                <div>
                  <h2 className="font-bold text-lg">Recebimentos online (Mercado Pago)</h2>
                  <p className={`text-sm mt-1 ${mutedText}`}>
                    {data.connection
                      ? `Conta Mercado Pago conectada · ${data.connection.collector_id}`
                      : data.configured
                        ? 'Conecte sua conta para receber dos seus alunos.'
                        : 'Integração Mercado Pago aguardando configuração do administrador.'}
                  </p>
                </div>
                <button
                  className={primaryBtn}
                  disabled={busy || !data.configured}
                  onClick={() =>
                    void perform(async () => {
                      const r = await billingRequest('connect');
                      window.location.assign(r.url);
                    })
                  }
                >
                  {data.connection ? 'Reconectar Mercado Pago' : 'Conectar Mercado Pago'}
                </button>
              </div>
              <p className={`text-sm ${mutedText}`}>
                Cada treinador recebe na própria conta. As mensalidades são pagas pelo checkout; não há débito automático no cartão.
              </p>

              {account?.platform_admin && (
                <div>
                  <button
                    type="button"
                    className={secondaryBtn}
                    onClick={() => setShowSettings(!showSettings)}
                  >
                    <Settings size={16} />
                    {showSettings ? 'Ocultar configuração' : 'Configurar integração'}
                  </button>
                </div>
              )}

              {showSettings && account?.platform_admin && (
                <form
                  className={`space-y-4 border-t pt-4 ${
                    isLight ? 'border-slate-200' : 'border-slate-800'
                  }`}
                  onSubmit={(e) => {
                    e.preventDefault();
                    void perform(async () => {
                      await billingRequest('settings', {
                        clientId,
                        clientSecret,
                        webhookSecret,
                      });
                      setClientSecret('');
                      setWebhookSecret('');
                      setClientId('');
                      setShowSettings(false);
                    }, 'Integração salva. Agora conecte sua conta Mercado Pago.');
                  }}
                >
                  <p className="text-sm">
                    Em{' '}
                    <a
                      href="https://www.mercadopago.com.br/developers/panel/app"
                      target="_blank"
                      rel="noreferrer"
                      className="underline text-emerald-600 dark:text-emerald-400"
                    >
                      Suas integrações do Mercado Pago
                    </a>
                    , cadastre o ProRun LB, habilite OAuth com PKCE e configure as URLs abaixo.
                  </p>
                  <label className="block text-sm font-medium">
                    URL de redirecionamento OAuth
                    <input
                      readOnly
                      className={`${inputClass} mt-1`}
                      value={data.callbackUrl}
                      onFocus={(e) => e.target.select()}
                    />
                  </label>
                  <label className="block text-sm font-medium">
                    URL de notificações (evento Pagamentos)
                    <input
                      readOnly
                      className={`${inputClass} mt-1`}
                      value={data.webhookUrl}
                      onFocus={(e) => e.target.select()}
                    />
                  </label>
                  <label className="block text-sm font-medium">
                    App ID
                    <input
                      required
                      autoComplete="off"
                      className={`${inputClass} mt-1`}
                      value={clientId}
                      onChange={(e) => setClientId(e.target.value)}
                    />
                  </label>
                  <label className="block text-sm font-medium">
                    Client Secret
                    <input
                      required
                      type="password"
                      autoComplete="new-password"
                      className={`${inputClass} mt-1`}
                      value={clientSecret}
                      onChange={(e) => setClientSecret(e.target.value)}
                    />
                  </label>
                  <label className="block text-sm font-medium">
                    Assinatura secreta dos Webhooks
                    <input
                      required
                      type="password"
                      autoComplete="new-password"
                      className={`${inputClass} mt-1`}
                      value={webhookSecret}
                      onChange={(e) => setWebhookSecret(e.target.value)}
                    />
                  </label>
                  <p className={`text-xs ${mutedText}`}>
                    As credenciais ficam no servidor e não são exibidas novamente.
                  </p>
                  <button disabled={busy} className={primaryBtn}>
                    Salvar integração
                  </button>
                </form>
              )}
            </section>
          )}
        </>
      )}
    </main>
  );
}
