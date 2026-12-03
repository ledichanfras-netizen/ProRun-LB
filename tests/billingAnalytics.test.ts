import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildBillingCsv,
  buildMonthlyBillingBuckets,
  buildPersonBillingSummaries,
  computeBillingPeriodStats,
  filterBillingInvoices,
} from '../utils/billingAnalytics';
import type { BillingInvoice, BillingMembership } from '../utils/billing';

const makeMember = (overrides: Partial<BillingMembership>): BillingMembership => ({
  id: 'm1',
  issuer_org_id: 'org1',
  subject_type: 'athlete',
  athlete_id: 'a1',
  coach_user_id: null,
  subject_name: 'João Silva',
  amount_cents: 25000,
  months: 1,
  first_due_date: '2026-11-01',
  enabled: true,
  grace_days: 5,
  complimentary_until: null,
  ...overrides,
});

const makeInvoice = (overrides: Partial<BillingInvoice>): BillingInvoice => ({
  id: 'inv1',
  membership_id: 'm1',
  issuer_org_id: 'org1',
  subject_name: 'João Silva',
  amount_cents: 25000,
  period_start: '2026-12-01',
  period_end: '2026-12-31',
  due_date: '2026-12-01',
  status: 'pending',
  checkout_url: null,
  paid_at: null,
  paid_method: null,
  paid_count: 0,
  ...overrides,
});

test('billingAnalytics computes monthly vs total stats, per-person ranking, and CSV export safely', () => {
  const today = '2026-12-10';
  const m1 = makeMember({ id: 'm1', subject_name: 'João Silva', subject_type: 'athlete' });
  const m2 = makeMember({
    id: 'm2',
    subject_name: 'Carlos Treinador',
    subject_type: 'coach',
    athlete_id: null,
    coach_user_id: 'c2',
    amount_cents: 40000,
  });

  const invoices: BillingInvoice[] = [
    makeInvoice({
      id: 'i1',
      membership_id: 'm1',
      subject_name: 'João Silva',
      due_date: '2026-11-05',
      period_start: '2026-11-05',
      period_end: '2026-12-04',
      status: 'paid',
      paid_at: '2026-11-05T15:00:00Z',
      paid_method: 'pix',
      paid_count: 1,
    }),
    makeInvoice({
      id: 'i2',
      membership_id: 'm1',
      subject_name: 'João Silva',
      due_date: '2026-12-05',
      period_start: '2026-12-05',
      period_end: '2027-01-04',
      status: 'pending', // overdue on 2026-12-10!
    }),
    makeInvoice({
      id: 'i3',
      membership_id: 'm2',
      subject_name: 'Carlos Treinador',
      amount_cents: 40000,
      due_date: '2026-12-08',
      period_start: '2026-12-08',
      period_end: '2027-01-07',
      status: 'paid',
      paid_at: '2026-12-08T14:00:00Z',
      paid_method: 'mercado_pago',
      paid_count: 1,
    }),
  ];

  const decStats = computeBillingPeriodStats(invoices, { month: '2026-12', today });
  assert.equal(decStats.receivedCents, 40000);
  assert.equal(decStats.paidCount, 1);
  assert.equal(decStats.pendingCents, 25000);
  assert.equal(decStats.overdueCents, 25000);
  assert.equal(decStats.methods[0].method, 'mercado_pago');

  const totalStats = computeBillingPeriodStats(invoices, { month: null, today });
  assert.equal(totalStats.receivedCents, 65000);
  assert.equal(totalStats.paidCount, 2);
  assert.equal(totalStats.overdueCents, 25000);

  const buckets = buildMonthlyBillingBuckets(invoices, today);
  assert.equal(buckets[0].month, '2026-12');
  assert.equal(buckets[1].month, '2026-11');
  assert.equal(buckets[1].receivedCents, 25000);

  const people = buildPersonBillingSummaries([m1, m2], invoices, { today, month: null });
  // João is overdue (rank 3) so he sorts ahead of paid Carlos (rank 0)
  assert.equal(people[0].membership.id, 'm1');
  assert.equal(people[0].overdueCents, 25000);
  assert.equal(people[0].receivedCents, 25000);
  assert.equal(people[1].membership.id, 'm2');
  assert.equal(people[1].receivedCents, 40000);

  const membersById = new Map([
    ['m1', m1],
    ['m2', m2],
  ]);
  const filteredOverdue = filterBillingInvoices(invoices, membersById, {
    month: '2026-12',
    status: 'overdue',
    subjectType: 'athlete',
    search: 'joao',
    today,
  });
  assert.equal(filteredOverdue.length, 1);
  assert.equal(filteredOverdue[0].id, 'i2');

  const csv = buildBillingCsv(
    [makeInvoice({ subject_name: '=HACK("x")' })],
    membersById,
    { pix: 'Pix' },
    today
  );
  assert.match(csv, /'=HACK/);
});
