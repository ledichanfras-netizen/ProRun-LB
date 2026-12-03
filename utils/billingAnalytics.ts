import {
  billingEntitlement,
  moneyBRL,
  type BillingInvoice,
  type BillingMembership,
} from './billing';

export type BillingPeriodMode = 'month' | 'all';
export type BillingSubjectFilter = 'all' | 'athlete' | 'coach';
export type BillingInvoiceFilter = 'all' | 'overdue' | 'pending' | 'paid' | 'reversed';

export interface MonthlyBillingBucket {
  month: string; // YYYY-MM
  label: string; // e.g., "dezembro de 2026"
  shortLabel: string; // e.g., "dez/2026"
  receivedCents: number;
  paidCount: number;
  pendingCents: number;
  pendingCount: number;
  overdueCents: number;
  overdueCount: number;
  expectedDueCents: number;
}

export interface MethodBreakdownItem {
  method: string;
  amountCents: number;
  count: number;
}

export interface BillingPeriodStats {
  receivedCents: number;
  paidCount: number;
  pendingCents: number;
  pendingCount: number;
  overdueCents: number;
  overdueCount: number;
  upcomingCents: number;
  methods: MethodBreakdownItem[];
}

export interface PersonBillingSummary {
  membership: BillingMembership;
  entitlement: ReturnType<typeof billingEntitlement>;
  receivedCents: number;
  paidCount: number;
  pendingCents: number;
  pendingCount: number;
  overdueCents: number;
  overdueCount: number;
  nextPendingInvoice: BillingInvoice | null;
  lastPaidInvoice: BillingInvoice | null;
  invoices: BillingInvoice[];
  attentionRank: number; // 3 = overdue, 2 = unpaid/restricted, 1 = pending upcoming, 0 = ok
}

const PT_BR_MONTHS = [
  'jan',
  'fev',
  'mar',
  'abr',
  'mai',
  'jun',
  'jul',
  'ago',
  'set',
  'out',
  'nov',
  'dez',
];

const PT_BR_MONTHS_LONG = [
  'Janeiro',
  'Fevereiro',
  'Março',
  'Abril',
  'Maio',
  'Junho',
  'Julho',
  'Agosto',
  'Setembro',
  'Outubro',
  'Novembro',
  'Dezembro',
];

export function normalizeBillingSearch(value: string | null | undefined): string {
  return String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLocaleLowerCase('pt-BR')
    .trim();
}

export function formatMonthLabel(monthKey: string, long = false): string {
  if (!/^\d{4}-\d{2}$/.test(monthKey)) return monthKey;
  const [year, monthStr] = monthKey.split('-');
  const idx = Number(monthStr) - 1;
  if (idx < 0 || idx > 11) return monthKey;
  return long ? `${PT_BR_MONTHS_LONG[idx]} ${year}` : `${PT_BR_MONTHS[idx]}/${year}`;
}

export function shiftMonthKey(monthKey: string, deltaMonths: number): string {
  if (!/^\d{4}-\d{2}$/.test(monthKey)) return monthKey;
  const [y, m] = monthKey.split('-').map(Number);
  const d = new Date(Date.UTC(y, m - 1 + deltaMonths, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
}

export function getInvoiceReceivedMonth(invoice: BillingInvoice): string {
  const source = invoice.paid_at || invoice.due_date || invoice.period_start;
  return source ? source.slice(0, 7) : '';
}

export function getInvoiceDueMonth(invoice: BillingInvoice): string {
  const source = invoice.due_date || invoice.period_start;
  return source ? source.slice(0, 7) : '';
}

export function isInvoiceOverdue(invoice: BillingInvoice, today: string): boolean {
  return invoice.status === 'pending' && invoice.due_date < today;
}

export function listAvailableBillingMonths(
  invoices: BillingInvoice[],
  today: string
): string[] {
  const set = new Set<string>();
  if (/^\d{4}-\d{2}/.test(today)) {
    set.add(today.slice(0, 7));
  }
  for (const inv of invoices) {
    const dueM = getInvoiceDueMonth(inv);
    if (/^\d{4}-\d{2}$/.test(dueM)) set.add(dueM);
    if (inv.status === 'paid') {
      const paidM = getInvoiceReceivedMonth(inv);
      if (/^\d{4}-\d{2}$/.test(paidM)) set.add(paidM);
    }
  }
  return Array.from(set).sort((a, b) => b.localeCompare(a));
}

export function computeBillingPeriodStats(
  invoices: BillingInvoice[],
  options: { month?: string | null; today: string }
): BillingPeriodStats {
  const { month, today } = options;
  let receivedCents = 0;
  let paidCount = 0;
  let pendingCents = 0;
  let pendingCount = 0;
  let overdueCents = 0;
  let overdueCount = 0;
  const methodTotals = new Map<string, { amountCents: number; count: number }>();

  for (const inv of invoices) {
    if (inv.status === 'cancelled') continue;

    if (inv.status === 'paid') {
      const recMonth = getInvoiceReceivedMonth(inv);
      if (!month || recMonth === month) {
        const paidUnits = Math.max(1, inv.paid_count || 1);
        const amount = inv.amount_cents * paidUnits;
        receivedCents += amount;
        paidCount += 1;
        const methodKey = inv.paid_method || 'outro';
        const prev = methodTotals.get(methodKey) || { amountCents: 0, count: 0 };
        methodTotals.set(methodKey, {
          amountCents: prev.amountCents + amount,
          count: prev.count + 1,
        });
      }
      continue;
    }

    if (inv.status === 'pending' || inv.status === 'reversed') {
      const dueMonth = getInvoiceDueMonth(inv);
      if (!month || dueMonth === month) {
        pendingCents += inv.amount_cents;
        pendingCount += 1;
        if (isInvoiceOverdue(inv, today)) {
          overdueCents += inv.amount_cents;
          overdueCount += 1;
        }
      }
    }
  }

  const methods: MethodBreakdownItem[] = Array.from(methodTotals.entries())
    .map(([method, data]) => ({ method, ...data }))
    .sort((a, b) => b.amountCents - a.amountCents);

  return {
    receivedCents,
    paidCount,
    pendingCents,
    pendingCount,
    overdueCents,
    overdueCount,
    upcomingCents: Math.max(0, pendingCents - overdueCents),
    methods,
  };
}

export function buildMonthlyBillingBuckets(
  invoices: BillingInvoice[],
  today: string
): MonthlyBillingBucket[] {
  const months = listAvailableBillingMonths(invoices, today);
  return months.map((month) => {
    const stats = computeBillingPeriodStats(invoices, { month, today });
    const duePaidCents = invoices
      .filter(
        (i) => i.status === 'paid' && getInvoiceDueMonth(i) === month
      )
      .reduce((sum, i) => sum + i.amount_cents, 0);

    return {
      month,
      label: formatMonthLabel(month, true),
      shortLabel: formatMonthLabel(month, false),
      receivedCents: stats.receivedCents,
      paidCount: stats.paidCount,
      pendingCents: stats.pendingCents,
      pendingCount: stats.pendingCount,
      overdueCents: stats.overdueCents,
      overdueCount: stats.overdueCount,
      expectedDueCents: duePaidCents + stats.pendingCents,
    };
  });
}

export function buildPersonBillingSummaries(
  members: BillingMembership[],
  invoices: BillingInvoice[],
  options: { today: string; month?: string | null }
): PersonBillingSummary[] {
  const { today, month } = options;
  const byMember = new Map<string, BillingInvoice[]>();
  for (const inv of invoices) {
    const list = byMember.get(inv.membership_id) || [];
    list.push(inv);
    byMember.set(inv.membership_id, list);
  }

  return members
    .map((membership) => {
      const allMemberInvoices = (byMember.get(membership.id) || []).slice().sort((a, b) =>
        b.due_date.localeCompare(a.due_date)
      );
      const scopedInvoices = month
        ? allMemberInvoices.filter((inv) => {
            if (inv.status === 'paid') {
              return getInvoiceReceivedMonth(inv) === month || getInvoiceDueMonth(inv) === month;
            }
            return getInvoiceDueMonth(inv) === month;
          })
        : allMemberInvoices;

      const entitlement = billingEntitlement(membership, allMemberInvoices, today);
      const stats = computeBillingPeriodStats(allMemberInvoices, { month, today });

      const nextPendingInvoice =
        allMemberInvoices
          .filter((i) => i.status === 'pending' || i.status === 'reversed')
          .sort((a, b) => a.due_date.localeCompare(b.due_date))[0] || null;

      const lastPaidInvoice =
        allMemberInvoices
          .filter((i) => i.status === 'paid')
          .sort((a, b) => (b.paid_at || b.due_date).localeCompare(a.paid_at || a.due_date))[0] ||
        null;

      let attentionRank = 0;
      if (stats.overdueCount > 0) attentionRank = 3;
      else if (membership.enabled && !entitlement.allowed) attentionRank = 2;
      else if (stats.pendingCount > 0) attentionRank = 1;

      return {
        membership,
        entitlement,
        receivedCents: stats.receivedCents,
        paidCount: stats.paidCount,
        pendingCents: stats.pendingCents,
        pendingCount: stats.pendingCount,
        overdueCents: stats.overdueCents,
        overdueCount: stats.overdueCount,
        nextPendingInvoice,
        lastPaidInvoice,
        invoices: scopedInvoices,
        attentionRank,
      };
    })
    .sort(
      (a, b) =>
        b.attentionRank - a.attentionRank ||
        b.overdueCents - a.overdueCents ||
        a.membership.subject_name.localeCompare(b.membership.subject_name, 'pt-BR')
    );
}

export function filterBillingInvoices(
  invoices: BillingInvoice[],
  membersById: Map<string, BillingMembership>,
  options: {
    month?: string | null;
    status: BillingInvoiceFilter;
    subjectType: BillingSubjectFilter;
    search: string;
    today: string;
  }
): BillingInvoice[] {
  const { month, status, subjectType, search, today } = options;
  const query = normalizeBillingSearch(search);

  return invoices
    .filter((inv) => {
      if (subjectType !== 'all') {
        const member = membersById.get(inv.membership_id);
        if (member && member.subject_type !== subjectType) return false;
      }

      if (month) {
        const matchesMonth =
          inv.status === 'paid'
            ? getInvoiceReceivedMonth(inv) === month
            : getInvoiceDueMonth(inv) === month;
        if (!matchesMonth) return false;
      }

      if (status === 'overdue') {
        if (!isInvoiceOverdue(inv, today)) return false;
      } else if (status === 'pending') {
        if (inv.status !== 'pending' && inv.status !== 'reversed') return false;
      } else if (status !== 'all') {
        if (inv.status !== status) return false;
      }

      if (query) {
        const target = normalizeBillingSearch(`${inv.subject_name} ${inv.issuer_name || ''}`);
        if (!target.includes(query)) return false;
      }

      return true;
    })
    .slice()
    .sort((a, b) => b.due_date.localeCompare(a.due_date));
}

export function buildBillingCsv(
  invoices: BillingInvoice[],
  membersById: Map<string, BillingMembership>,
  methodNames: Record<string, string>,
  today: string
): string {
  const escapeCell = (val: unknown) => {
    const str = String(val ?? '').replace(/^[=+@-]/, "'$&").replace(/"/g, '""');
    return `"${str}"`;
  };
  const header = [
    'Nome',
    'Perfil',
    'Valor',
    'Status',
    'Vencimento',
    'Periodo inicio',
    'Periodo fim',
    'Parcela',
    'Data recebimento',
    'Forma pagamento',
    'Recebedor',
  ];
  const rows = invoices.map((i) => {
    const member = membersById.get(i.membership_id);
    const roleLabel = member?.subject_type === 'coach' ? 'Treinador' : 'Aluno';
    const statusLabel =
      i.status === 'paid'
        ? 'Pago'
        : i.status === 'cancelled'
          ? 'Cancelado'
          : i.status === 'reversed'
            ? 'Estornado'
            : i.due_date < today
              ? 'Vencido'
              : 'Pendente';
    return [
      i.subject_name,
      roleLabel,
      moneyBRL(i.amount_cents),
      statusLabel,
      i.due_date,
      i.period_start,
      i.period_end,
      `${i.installment_number || 1}/${i.installment_count || 1}`,
      i.paid_at ? i.paid_at.slice(0, 10) : '',
      i.paid_method ? methodNames[i.paid_method] || i.paid_method : '',
      i.issuer_name || '',
    ]
      .map(escapeCell)
      .join(';');
  });

  return '\uFEFF' + [header.map(escapeCell).join(';'), ...rows].join('\r\n');
}
