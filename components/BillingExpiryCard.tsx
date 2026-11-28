import React from 'react';
import { Link } from 'react-router-dom';
import { Bell, MessageCircle, ChevronRight, AlertTriangle } from 'lucide-react';
import { useApp } from '../contexts/AppContext';
import { billingWhatsappLink, type BillingAlert } from '../utils/billing';

function formatAlertDate(isoDate: string | null | undefined, fullYear: boolean): string {
  if (!isoDate) return '';
  const parts = isoDate.slice(0, 10).split('-');
  if (parts.length !== 3) return isoDate;
  return fullYear ? `${parts[2]}/${parts[1]}/${parts[0]}` : `${parts[2]}/${parts[1]}`;
}

function formatUrgencyLabel(daysRemaining: number): { label: string; isOverdue: boolean } {
  if (!Number.isFinite(daysRemaining)) {
    return { label: 'Pendente', isOverdue: false };
  }
  if (daysRemaining < 0) {
    const abs = Math.abs(Math.round(daysRemaining));
    return {
      label: abs === 1 ? 'Venceu ontem' : `Venceu há ${abs}d`,
      isOverdue: true,
    };
  }
  if (daysRemaining === 0) {
    return { label: 'Vence hoje', isOverdue: true };
  }
  if (daysRemaining === 1) {
    return { label: 'Vence amanhã', isOverdue: false };
  }
  return { label: `Vence em ${Math.round(daysRemaining)}d`, isOverdue: false };
}

function buildCompactDetails(alert: BillingAlert, fullYear: boolean): string {
  const kindLabel = alert.kind === 'renewal' ? 'Plano até' : 'Vencimento';
  const targetStr = formatAlertDate(alert.target_date, fullYear);
  const parts = [targetStr ? `${kindLabel} ${targetStr}` : ''];
  if (alert.restriction_date) {
    parts.push(`Restrição ${formatAlertDate(alert.restriction_date, fullYear)}`);
  }
  return parts.filter(Boolean).join(' · ');
}

export function BillingExpiryCard({ expanded = false }: { expanded?: boolean }) {
  const { billingAlerts, userRole, theme } = useApp();
  if (!billingAlerts.length) return null;

  const isLight = theme === 'light';
  const visible = expanded ? billingAlerts : billingAlerts.slice(0, 3);
  const remainingCount = billingAlerts.length - visible.length;
  const isCoach = userRole === 'coach';

  return (
    <section
      aria-label="Avisos de vencimento"
      className={`rounded-2xl border px-4 py-3.5 transition-colors ${
        isLight
          ? 'border-amber-300 bg-amber-50/95 text-slate-900'
          : 'border-amber-400/25 bg-amber-500/10 text-slate-100'
      }`}
    >
      {/* Header compacto em linha única */}
      <div
        className={`flex items-center justify-between gap-2 pb-2 border-b ${
          isLight ? 'border-amber-200/80' : 'border-amber-400/20'
        }`}
      >
        <h2 className="font-bold text-sm sm:text-base tracking-tight flex items-center gap-2 min-w-0">
          <Bell
            className={`shrink-0 ${isLight ? 'text-amber-600' : 'text-amber-400'}`}
            size={17}
          />
          <span className="truncate">
            {isCoach ? 'Planos a vencer' : 'Seu plano e pagamentos'}
          </span>
          <span
            className={`text-xs font-semibold tabular-nums whitespace-nowrap shrink-0 ${
              isLight ? 'text-amber-800' : 'text-amber-300'
            }`}
          >
            ({billingAlerts.length})
          </span>
        </h2>

        <Link
          to="/subscriptions"
          className={`inline-flex items-center gap-0.5 text-xs font-semibold hover:underline whitespace-nowrap shrink-0 min-h-[44px] pl-2 ${
            isLight ? 'text-emerald-700' : 'text-emerald-400'
          }`}
        >
          <span>Mensalidades</span>
          <ChevronRight size={15} />
        </Link>
      </div>

      {/* Lista enxuta de avisos */}
      <div className={`divide-y ${isLight ? 'divide-amber-200/70' : 'divide-amber-400/15'}`}>
        {visible.map((alert) => {
          const urgency = formatUrgencyLabel(alert.days_remaining);
          const details = buildCompactDetails(alert, expanded);
          const isIssuer = alert.audience === 'issuer';

          return (
            <article
              key={alert.id}
              className="py-2.5 first:pt-2.5 last:pb-0.5 flex items-center justify-between gap-3"
            >
              <div className="min-w-0 flex-1">
                <div className="flex items-baseline flex-wrap gap-x-1.5 gap-y-0.5">
                  <h3
                    className={`font-bold text-sm truncate max-w-full ${
                      isLight ? 'text-slate-900' : 'text-white'
                    }`}
                  >
                    {isIssuer ? alert.subject_name : alert.title}
                  </h3>
                  {isIssuer && (
                    <>
                      <span
                        aria-hidden="true"
                        className={`text-xs ${isLight ? 'text-slate-400' : 'text-slate-500'}`}
                      >
                        ·
                      </span>
                      <span
                        className={`inline-flex items-center gap-1 text-xs font-semibold tabular-nums whitespace-nowrap ${
                          urgency.isOverdue
                            ? isLight
                              ? 'text-rose-700'
                              : 'text-rose-400'
                            : isLight
                            ? 'text-amber-800'
                            : 'text-amber-300'
                        }`}
                      >
                        {urgency.isOverdue && <AlertTriangle size={12} className="shrink-0" />}
                        {urgency.label}
                      </span>
                    </>
                  )}
                </div>

                {details && (
                  <p
                    className={`text-xs tabular-nums mt-0.5 truncate ${
                      isLight ? 'text-slate-600' : 'text-slate-300'
                    }`}
                  >
                    {details}
                  </p>
                )}

                {!isIssuer && expanded && alert.message && (
                  <p
                    className={`text-xs mt-1 leading-relaxed ${
                      isLight ? 'text-slate-600' : 'text-slate-300'
                    }`}
                  >
                    {alert.message}
                  </p>
                )}
              </div>

              {isIssuer ? (
                <a
                  href={billingWhatsappLink(alert)}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label={`Contatar ${alert.subject_name} via WhatsApp`}
                  className="inline-flex shrink-0 items-center justify-center gap-1.5 min-h-[44px] px-3.5 rounded-xl bg-emerald-700 hover:bg-emerald-600 text-white font-semibold text-xs whitespace-nowrap transition-colors"
                >
                  <MessageCircle size={15} />
                  <span>Contatar</span>
                </a>
              ) : (
                !expanded && (
                  <Link
                    to="/subscriptions"
                    className={`inline-flex shrink-0 items-center justify-center gap-1 min-h-[44px] px-3 rounded-xl border font-semibold text-xs whitespace-nowrap transition-colors ${
                      isLight
                        ? 'border-emerald-700/25 text-emerald-800 hover:bg-emerald-500/10'
                        : 'border-emerald-400/30 text-emerald-300 hover:bg-emerald-500/10'
                    }`}
                  >
                    <span>Regularizar</span>
                  </Link>
                )
              )}
            </article>
          );
        })}
      </div>

      {!expanded && remainingCount > 0 && (
        <div
          className={`pt-2 mt-1 border-t ${
            isLight ? 'border-amber-200/80' : 'border-amber-400/20'
          }`}
        >
          <Link
            to="/subscriptions"
            className={`inline-flex items-center gap-1 text-xs font-semibold hover:underline min-h-[36px] ${
              isLight ? 'text-amber-900' : 'text-amber-200'
            }`}
          >
            <span>
              Ver mais {remainingCount} {remainingCount === 1 ? 'pendência' : 'pendências'}
            </span>
            <ChevronRight size={14} />
          </Link>
        </div>
      )}
    </section>
  );
}
