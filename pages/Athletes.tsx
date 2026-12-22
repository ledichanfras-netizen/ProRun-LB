import React, { useEffect, useMemo, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  CalendarDays,
  Check,
  CheckCircle2,
  ChevronDown,
  ClipboardCheck,
  Copy,
  Edit2,
  MessageSquare,
  Play,
  Plus,
  Search,
  Trash2,
  Trophy,
  Users,
  X,
} from 'lucide-react';
import { AthletePhoto } from '../components/AthletePhoto';
import { useApp } from '../contexts/AppContext';
import type { Athlete, ExperienceLevel } from '../types';
import { AthleteDeleteError, DELETE_ATHLETE_RPC_SQL } from '../utils/athleteDelete';
import {
  buildAthleteDirectory,
  filterAthleteDirectory,
  formatShortBrDate,
  sortAthleteDirectory,
  type AthleteDirectoryItem,
  type DirectoryFilterTab,
  type DirectorySortBy,
} from '../utils/athletesDirectory';
import { getTodayDateString } from '../utils/time';

const Athletes: React.FC = () => {
  const {
    athletes,
    athletePlans,
    updateAthlete,
    deleteAthlete,
    setSelectedAthleteId,
    selectedAthleteId,
    theme,
  } = useApp();
  const isLight = theme === 'light';
  const location = useLocation();
  const navigate = useNavigate();
  const today = getTodayDateString();

  const [filterTab, setFilterTab] = useState<DirectoryFilterTab>('all');
  const [experienceFilter, setExperienceFilter] = useState<'all' | ExperienceLevel>('all');
  const [sortBy, setSortBy] = useState<DirectorySortBy>('attention');
  const [searchTerm, setSearchTerm] = useState('');
  const [deleteModal, setDeleteModal] = useState<{ isOpen: boolean; id: string | null; name: string }>({
    isOpen: false,
    id: null,
    name: '',
  });
  const [isDeleting, setIsDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [deleteNeedsSetup, setDeleteNeedsSetup] = useState(false);
  const [copiedSetupSql, setCopiedSetupSql] = useState(false);

  useEffect(() => {
    const param = new URLSearchParams(location.search).get('filter') || (location.state as any)?.filter;
    if (param === 'risk' || param === 'needs_plan' || param === 'feedback_pending') {
      setFilterTab(param);
    } else {
      setFilterTab('all');
    }
  }, [location]);

  const directoryItems = useMemo(
    () => buildAthleteDirectory(athletes, athletePlans, today),
    [athletes, athletePlans, today]
  );

  const summaryCounts = useMemo(
    () => ({
      total: directoryItems.length,
      needsPlan: directoryItems.filter((item) => item.needsPlanAttention).length,
      risk: directoryItems.filter((item) => item.isAtRisk).length,
      feedbackPending: directoryItems.filter((item) => item.pendingFeedbackCount > 0).length,
    }),
    [directoryItems]
  );

  const visibleItems = useMemo(() => {
    const filtered = filterAthleteDirectory(directoryItems, {
      search: searchTerm,
      filterTab,
      experienceFilter,
    });
    return sortAthleteDirectory(filtered, sortBy);
  }, [directoryItems, searchTerm, filterTab, experienceFilter, sortBy]);

  const focusedItem = useMemo(
    () => directoryItems.find((item) => item.athlete.id === selectedAthleteId) || null,
    [directoryItems, selectedAthleteId]
  );

  const surface = isLight
    ? 'bg-white border-slate-200 text-slate-900'
    : 'bg-slate-900 border-slate-800 text-slate-100';
  const muted = isLight ? 'text-slate-600' : 'text-slate-400';
  const subtleBg = isLight ? 'bg-slate-50 border-slate-200' : 'bg-slate-950/70 border-slate-800';

  const handleEditClick = (athlete: Athlete) => {
    setSelectedAthleteId(athlete.id);
    navigate(`/athletes/${athlete.id}/edit`);
  };

  const handleOpenRoute = (athleteId: string, route: string) => {
    setSelectedAthleteId(athleteId);
    navigate(route);
  };

  const confirmDelete = (e: React.MouseEvent, id: string, name: string) => {
    e.stopPropagation();
    setDeleteError(null);
    setDeleteNeedsSetup(false);
    setCopiedSetupSql(false);
    setDeleteModal({ isOpen: true, id, name });
  };

  const copyDeleteSetupSql = async () => {
    try {
      await navigator.clipboard.writeText(DELETE_ATHLETE_RPC_SQL);
    } catch {
      const textarea = document.createElement('textarea');
      textarea.value = DELETE_ATHLETE_RPC_SQL;
      textarea.style.position = 'fixed';
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);
      textarea.select();
      try {
        document.execCommand('copy');
      } finally {
        document.body.removeChild(textarea);
      }
    }
    setCopiedSetupSql(true);
    window.setTimeout(() => setCopiedSetupSql(false), 3000);
  };

  const executeDelete = async () => {
    if (!deleteModal.id || isDeleting) return;
    setIsDeleting(true);
    setDeleteError(null);
    setDeleteNeedsSetup(false);
    try {
      await deleteAthlete(deleteModal.id);
      setDeleteModal({ isOpen: false, id: null, name: '' });
    } catch (err: any) {
      setDeleteError(err?.message || 'Não foi possível excluir o atleta no banco de dados.');
      setDeleteNeedsSetup(err instanceof AthleteDeleteError && err.needsSetup);
    } finally {
      setIsDeleting(false);
    }
  };

  const handleLevelChange = (athleteId: string, level: ExperienceLevel) => {
    updateAthlete(athleteId, { experience: level });
  };

  const getPlanStatusColor = (item: AthleteDirectoryItem) => {
    if (item.planStatus === 'no_plan' || item.planStatus === 'ended') {
      return isLight ? 'text-amber-700' : 'text-amber-400';
    }
    if (item.planStatus === 'unpublished' || item.planStatus === 'undated' || item.planStatus === 'ending_soon') {
      return isLight ? 'text-sky-700' : 'text-sky-400';
    }
    return isLight ? 'text-emerald-700' : 'text-emerald-400';
  };

  return (
    <div className="space-y-6 animate-fade-in">
      {/* Delete Confirmation Modal */}
      {deleteModal.isOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-athlete-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 backdrop-blur-sm p-4"
        >
          <div className={`rounded-3xl border shadow-2xl p-6 sm:p-8 max-w-md w-full ${surface}`}>
            <div className="flex items-center gap-3 text-red-500 mb-4">
              <div className="bg-red-500/10 p-3 rounded-2xl">
                <AlertTriangle className="w-6 h-6" />
              </div>
              <h2 id="delete-athlete-title" className="text-xl font-black uppercase italic tracking-tight">
                Excluir Atleta?
              </h2>
            </div>
            <p className={`text-sm mb-2 ${muted}`}>Você está prestes a remover permanentemente do elenco:</p>
            <p className="font-black text-lg uppercase italic tracking-tight mb-4">{deleteModal.name}</p>
            {deleteError && (
              <div
                role="alert"
                className={`mb-5 p-4 rounded-2xl border text-xs leading-relaxed space-y-3 ${
                  isLight
                    ? 'bg-red-50 border-red-200 text-red-800'
                    : 'bg-red-950/40 border-red-500/40 text-red-100'
                }`}
              >
                <p className="font-semibold">{deleteError}</p>
                {deleteNeedsSetup && (
                  <div
                    className={`p-3 rounded-xl border space-y-2.5 ${
                      isLight
                        ? 'bg-white border-red-200/80 text-slate-700'
                        : 'bg-slate-900/90 border-slate-700 text-slate-200'
                    }`}
                  >
                    <p className="font-bold text-[11px] uppercase tracking-wider text-emerald-600 dark:text-emerald-400">
                      Liberar exclusão com 1 clique (fazer 1 vez)
                    </p>
                    <ol className="list-decimal list-inside space-y-1 text-[11px] leading-snug">
                      <li>Toque em <strong>Copiar SQL</strong> abaixo.</li>
                      <li>No Supabase, abra <strong>SQL Editor</strong>, cole e clique em <strong>Run</strong>.</li>
                      <li>Volte aqui e toque em <strong>Confirmar exclusão</strong>.</li>
                    </ol>
                    <button
                      type="button"
                      onClick={() => void copyDeleteSetupSql()}
                      className={`w-full min-h-[40px] px-3.5 py-2 rounded-xl text-[11px] font-black uppercase tracking-wider flex items-center justify-center gap-2 transition-colors cursor-pointer ${
                        copiedSetupSql
                          ? 'bg-emerald-600 text-white'
                          : isLight
                          ? 'bg-slate-900 hover:bg-slate-800 text-white'
                          : 'bg-emerald-500 hover:bg-emerald-400 text-slate-950'
                      }`}
                    >
                      {copiedSetupSql ? (
                        <>
                          <Check className="w-4 h-4" /> SQL copiado!
                        </>
                      ) : (
                        <>
                          <Copy className="w-4 h-4" /> Copiar SQL
                        </>
                      )}
                    </button>
                  </div>
                )}
              </div>
            )}
            <div className="flex gap-3 justify-end">
              <button
                type="button"
                disabled={isDeleting}
                onClick={() => {
                  setDeleteError(null);
                  setDeleteNeedsSetup(false);
                  setCopiedSetupSql(false);
                  setDeleteModal({ isOpen: false, id: null, name: '' });
                }}
                className={`min-h-[44px] px-5 py-2.5 rounded-xl border text-xs font-bold cursor-pointer disabled:opacity-50 ${
                  isLight ? 'border-slate-200 text-slate-600 hover:bg-slate-100' : 'border-slate-700 text-slate-300 hover:bg-slate-800'
                }`}
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={isDeleting}
                onClick={() => void executeDelete()}
                className="min-h-[44px] px-5 py-2.5 bg-red-600 hover:bg-red-500 text-white rounded-xl text-xs font-bold flex items-center gap-2 cursor-pointer disabled:opacity-60"
              >
                <Trash2 className="w-4 h-4" /> {isDeleting ? 'Excluindo...' : 'Confirmar exclusão'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Header */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-black uppercase italic tracking-tight">Meus Atletas</h1>
          <p className={`text-sm mt-1 ${muted}`}>
            Escolha um aluno, acompanhe o status da planilha e acesse treinos e prescrição em 1 clique.
          </p>
        </div>
        <button
          type="button"
          onClick={() => navigate('/athletes/new')}
          className="w-full sm:w-auto min-h-[44px] bg-emerald-600 hover:bg-emerald-500 text-white px-5 py-2.5 rounded-2xl flex items-center justify-center gap-2 font-bold text-xs uppercase tracking-wider shadow-lg shadow-emerald-600/20 whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Plus className="w-4 h-4" /> Novo Atleta
        </button>
      </div>

      {/* Focused Athlete Quick-Action Bar */}
      {focusedItem && (
        <section
          aria-label="Atleta em foco"
          className={`rounded-2xl border p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4 ${
            isLight ? 'bg-emerald-50/70 border-emerald-200 text-slate-900' : 'bg-emerald-950/20 border-emerald-500/30 text-slate-100'
          }`}
        >
          <div className="flex items-center gap-3 min-w-0">
            <AthletePhoto name={focusedItem.athlete.name} src={focusedItem.athlete.profilePhoto} className="w-11 h-11 rounded-xl" />
            <div className="min-w-0">
              <div className="flex items-center gap-2 text-[11px] font-bold text-emerald-600 dark:text-emerald-400">
                <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                <span>Atleta em foco</span>
              </div>
              <p className="font-black text-base uppercase italic tracking-tight truncate">{focusedItem.athlete.name}</p>
              <p className={`text-xs truncate ${muted}`}>
                {focusedItem.athlete.experience || 'Nível não informado'}
                <span aria-hidden="true"> · </span>
                {focusedItem.planStatusLabel}
                {focusedItem.goalLabel ? (
                  <>
                    <span aria-hidden="true"> · </span>
                    {focusedItem.goalLabel}
                  </>
                ) : null}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => navigate('/periodization')}
              className="min-h-[44px] px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
            >
              <CalendarDays className="w-4 h-4" /> Prescrever
            </button>
            <button
              type="button"
              onClick={() => navigate('/athlete-portal')}
              className={`min-h-[44px] px-4 py-2 rounded-xl border text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${surface}`}
            >
              <Play className="w-4 h-4 text-emerald-500" /> Ver Treinos
            </button>
            <button
              type="button"
              onClick={() => navigate('/assessments')}
              className={`min-h-[44px] px-4 py-2 rounded-xl border text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${surface}`}
            >
              <ClipboardCheck className="w-4 h-4 text-sky-500" /> Avaliações
            </button>
            <button
              type="button"
              onClick={() => navigate(`/athletes/${focusedItem.athlete.id}/edit`)}
              className={`min-h-[44px] px-4 py-2 rounded-xl border text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${surface}`}
            >
              <Edit2 className="w-4 h-4" /> Perfil
            </button>
            <button
              type="button"
              onClick={() => setSelectedAthleteId(null)}
              aria-label="Limpar atleta em foco"
              title="Limpar atleta em foco"
              className={`min-h-[44px] min-w-[44px] px-3 py-2 rounded-xl border text-xs font-bold inline-flex items-center justify-center cursor-pointer ${surface}`}
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </section>
      )}

      {/* 4 Clickable Summary Triage Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {[
          {
            key: 'all' as const,
            label: 'Total no elenco',
            value: summaryCounts.total,
            hint: 'Ver todos os atletas',
            icon: Users,
            tone: 'text-emerald-600 dark:text-emerald-400',
          },
          {
            key: 'needs_plan' as const,
            label: 'Planilha / renovação',
            value: summaryCounts.needsPlan,
            hint: 'Sem ciclo, rascunho ou reta final',
            icon: CalendarDays,
            tone: 'text-sky-600 dark:text-sky-400',
          },
          {
            key: 'risk' as const,
            label: 'Em alerta / risco',
            value: summaryCounts.risk,
            hint: 'Baixa adesão ou prontidão em queda',
            icon: AlertTriangle,
            tone: 'text-amber-600 dark:text-amber-400',
          },
          {
            key: 'feedback_pending' as const,
            label: 'Feedback pendente',
            value: summaryCounts.feedbackPending,
            hint: 'Comentários aguardando resposta',
            icon: MessageSquare,
            tone: 'text-violet-600 dark:text-violet-400',
          },
        ].map((card) => {
          const Icon = card.icon;
          const active = filterTab === card.key;
          return (
            <button
              key={card.key}
              type="button"
              aria-pressed={active}
              onClick={() => setFilterTab(card.key)}
              className={`text-left rounded-2xl border p-4 transition-colors cursor-pointer ${surface} ${
                active ? 'ring-2 ring-emerald-500/60' : 'hover:border-emerald-500/40'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className={`text-xs font-bold ${muted}`}>{card.label}</span>
                <Icon className={`w-4 h-4 shrink-0 ${card.tone}`} aria-hidden="true" />
              </div>
              <p className={`text-2xl sm:text-3xl font-black tabular-nums mt-2 ${card.tone}`}>{card.value}</p>
              <p className={`text-[11px] mt-1 truncate ${muted}`}>{card.hint}</p>
            </button>
          );
        })}
      </div>

      {/* Search, Segmented Filters & Sort Bar */}
      <div className={`rounded-2xl border p-4 space-y-3 ${surface}`}>
        <div className="flex flex-col md:flex-row gap-3">
          <div className="relative flex-1 min-w-0">
            <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 w-4 h-4 pointer-events-none" />
            <input
              type="search"
              aria-label="Pesquisar atleta"
              placeholder="Buscar por nome, e-mail, objetivo ou prova..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className={`w-full min-h-[44px] pl-10 pr-10 py-2.5 rounded-xl border text-sm font-medium outline-none focus:ring-2 focus:ring-emerald-500/40 [&::-webkit-search-cancel-button]:hidden ${subtleBg}`}
            />
            {searchTerm && (
              <button
                type="button"
                aria-label="Limpar busca"
                onClick={() => setSearchTerm('')}
                className="absolute right-1 top-1/2 -translate-y-1/2 w-9 h-9 flex items-center justify-center rounded-lg text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>

          <div className="flex flex-wrap sm:flex-nowrap gap-2 shrink-0">
            <div className="relative flex-1 sm:flex-initial min-w-[140px]">
              <select
                aria-label="Filtrar por nível técnico"
                value={experienceFilter}
                onChange={(e) => setExperienceFilter(e.target.value as 'all' | ExperienceLevel)}
                className={`appearance-none w-full min-h-[44px] pl-3.5 pr-8 py-2.5 rounded-xl border text-xs font-bold outline-none focus:ring-2 focus:ring-emerald-500/40 cursor-pointer ${subtleBg}`}
              >
                <option value="all">Todos os níveis</option>
                <option value="Iniciante">Iniciante</option>
                <option value="Intermediário">Intermediário</option>
                <option value="Avançado">Avançado</option>
                <option value="Elite">Elite</option>
              </select>
              <ChevronDown className="w-3.5 h-3.5 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none opacity-60" />
            </div>

            <div className="relative flex-1 sm:flex-initial min-w-[175px]">
              <select
                aria-label="Ordenar atletas"
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as DirectorySortBy)}
                className={`appearance-none w-full min-h-[44px] pl-3.5 pr-8 py-2.5 rounded-xl border text-xs font-bold outline-none focus:ring-2 focus:ring-emerald-500/40 cursor-pointer ${subtleBg}`}
              >
                <option value="attention">Precisa de atenção</option>
                <option value="name">Ordem alfabética (A–Z)</option>
                <option value="recent_workout">Treino mais recente</option>
                <option value="adherence_asc">Menor adesão</option>
                <option value="adherence_desc">Maior adesão</option>
              </select>
              <ChevronDown className="w-3.5 h-3.5 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none opacity-60" />
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Filtrar atletas por status">
            {[
              { key: 'all' as const, label: `Todos (${summaryCounts.total})` },
              { key: 'needs_plan' as const, label: `Planilha / Ciclo (${summaryCounts.needsPlan})` },
              { key: 'risk' as const, label: `Em Alerta (${summaryCounts.risk})` },
              { key: 'feedback_pending' as const, label: `Feedback (${summaryCounts.feedbackPending})` },
            ].map((tab) => {
              const active = filterTab === tab.key;
              return (
                <button
                  key={tab.key}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setFilterTab(tab.key)}
                  className={`min-h-[40px] px-3.5 py-2 rounded-xl text-xs font-bold transition-colors whitespace-nowrap cursor-pointer ${
                    active
                      ? 'bg-emerald-600 text-white'
                      : isLight
                        ? 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                        : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>
          <p aria-live="polite" className={`text-xs font-semibold tabular-nums ${muted}`}>
            Exibindo {visibleItems.length} de {summaryCounts.total}
          </p>
        </div>
      </div>

      {/* Empty State */}
      {visibleItems.length === 0 ? (
        <div className={`rounded-2xl border p-12 text-center space-y-3 ${surface}`}>
          <Users className="w-10 h-10 mx-auto text-slate-400" />
          <p className="font-bold text-base">
            {athletes.length === 0 ? 'Nenhum atleta cadastrado no elenco ainda.' : 'Nenhum atleta encontrado com esses filtros.'}
          </p>
          <p className={`text-sm ${muted}`}>
            {athletes.length === 0
              ? 'Cadastre seu primeiro aluno para montar planilhas e acompanhar os treinos.'
              : 'Limpe a busca ou altere o filtro de status para ver os outros atletas.'}
          </p>
          {athletes.length === 0 ? (
            <button
              type="button"
              onClick={() => navigate('/athletes/new')}
              className="min-h-[44px] px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold inline-flex items-center gap-2 cursor-pointer"
            >
              <Plus className="w-4 h-4" /> Cadastrar primeiro atleta
            </button>
          ) : (
            <button
              type="button"
              onClick={() => {
                setSearchTerm('');
                setFilterTab('all');
                setExperienceFilter('all');
              }}
              className="min-h-[44px] px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold cursor-pointer"
            >
              Mostrar todos os atletas
            </button>
          )}
        </div>
      ) : (
        <>
          {/* Mobile & Tablet Responsive Cards (no horizontal scroll) */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 lg:hidden">
            {visibleItems.map((item) => {
              const { athlete } = item;
              const isSelected = selectedAthleteId === athlete.id;
              return (
                <article
                  key={athlete.id}
                  className={`rounded-2xl border p-4 space-y-3 transition-colors ${surface} ${
                    isSelected ? 'ring-2 ring-emerald-500/70' : ''
                  }`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <button
                      type="button"
                      onClick={() => setSelectedAthleteId(athlete.id)}
                      className="flex items-center gap-3 min-w-0 text-left cursor-pointer"
                    >
                      <AthletePhoto name={athlete.name} src={athlete.profilePhoto} className="w-11 h-11 rounded-xl" />
                      <div className="min-w-0">
                        <p className="font-black text-sm uppercase italic tracking-tight truncate">{athlete.name}</p>
                        <p className={`text-xs truncate ${muted}`}>
                          {item.goalLabel || athlete.email}
                        </p>
                      </div>
                    </button>

                    <button
                      type="button"
                      onClick={() => setSelectedAthleteId(isSelected ? null : athlete.id)}
                      aria-pressed={isSelected}
                      className={`min-h-[40px] px-3 py-1.5 rounded-xl text-xs font-bold border shrink-0 cursor-pointer ${
                        isSelected
                          ? 'bg-emerald-600 border-emerald-600 text-white'
                          : isLight
                            ? 'bg-slate-50 border-slate-200 text-slate-700'
                            : 'bg-slate-800 border-slate-700 text-slate-200'
                      }`}
                    >
                      {isSelected ? 'Em foco' : 'Focar'}
                    </button>
                  </div>

                  {/* Unboxed Typographic Metadata */}
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs tabular-nums">
                    <span className={`font-bold ${getPlanStatusColor(item)}`}>{item.planStatusLabel}</span>
                    <span aria-hidden="true" className={muted}>·</span>
                    <span className={item.adherenceRate !== null && item.adherenceRate < 50 ? 'font-bold text-amber-500' : muted}>
                      {item.adherenceRate !== null ? `${item.adherenceRate}% adesão` : 'Sem treinos publicados'}
                    </span>
                    <span aria-hidden="true" className={muted}>·</span>
                    <span className={muted}>Índice {athlete.metrics?.vdot || '--'}</span>
                  </div>

                  {item.latestCompleted && (
                    <p className={`text-xs truncate ${muted}`}>
                      Último: {formatShortBrDate(item.latestCompleted.date)} · {item.latestCompleted.type}
                      {item.latestCompleted.rpe != null ? ` · PSE ${item.latestCompleted.rpe}/10` : ''}
                      {item.pendingFeedbackCount > 0 ? ' · Feedback pendente' : ''}
                    </p>
                  )}

                  {item.isAtRisk && item.alertReasons.length > 0 && (
                    <p className="text-xs font-semibold text-amber-600 dark:text-amber-400 flex items-center gap-1.5">
                      <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                      <span className="truncate">{item.alertReasons[0]}</span>
                    </p>
                  )}

                  {/* Inline Experience + Primary Actions */}
                  <div className="pt-2 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
                    <div className="relative">
                      <select
                        aria-label={`Nível técnico de ${athlete.name}`}
                        value={athlete.experience || ''}
                        onChange={(e) => {
                          if (e.target.value) handleLevelChange(athlete.id, e.target.value as ExperienceLevel);
                        }}
                        className={`appearance-none min-h-[40px] pl-3 pr-7 py-1.5 rounded-xl border text-xs font-bold cursor-pointer ${subtleBg}`}
                      >
                        {!athlete.experience && <option value="">Não informado</option>}
                        <option value="Iniciante">Iniciante</option>
                        <option value="Intermediário">Intermediário</option>
                        <option value="Avançado">Avançado</option>
                        <option value="Elite">Elite</option>
                      </select>
                      <ChevronDown className="w-3 h-3 absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none opacity-60" />
                    </div>

                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => handleOpenRoute(athlete.id, '/periodization')}
                        className="min-h-[40px] px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold cursor-pointer"
                      >
                        Prescrever
                      </button>
                      <button
                        type="button"
                        onClick={() => handleOpenRoute(athlete.id, '/athlete-portal')}
                        className={`min-h-[40px] px-3 py-1.5 rounded-xl border text-xs font-bold cursor-pointer ${
                          isLight ? 'border-slate-200 text-slate-700 hover:bg-slate-100' : 'border-slate-700 text-slate-200 hover:bg-slate-800'
                        }`}
                      >
                        Treinos
                      </button>
                      <button
                        type="button"
                        onClick={() => handleEditClick(athlete)}
                        aria-label={`Editar perfil de ${athlete.name}`}
                        className={`min-h-[40px] min-w-[40px] p-2 rounded-xl border flex items-center justify-center cursor-pointer ${
                          isLight ? 'border-slate-200 text-slate-600 hover:bg-slate-100' : 'border-slate-700 text-slate-300 hover:bg-slate-800'
                        }`}
                      >
                        <Edit2 className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={(e) => confirmDelete(e, athlete.id, athlete.name)}
                        aria-label={`Remover ${athlete.name}`}
                        className={`min-h-[40px] min-w-[40px] p-2 rounded-xl border flex items-center justify-center text-red-500 cursor-pointer ${
                          isLight ? 'border-slate-200 hover:bg-red-50' : 'border-slate-700 hover:bg-red-950/30'
                        }`}
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>

          {/* Desktop Triage Table (1440px-ready, zero horizontal clutter) */}
          <div className={`hidden lg:block rounded-2xl border overflow-hidden ${surface}`}>
            <table className="w-full text-left border-collapse">
              <thead>
                <tr
                  className={`text-xs font-bold border-b ${
                    isLight ? 'bg-slate-50 text-slate-600 border-slate-200' : 'bg-slate-950/60 text-slate-400 border-slate-800'
                  }`}
                >
                  <th className="py-3.5 px-4 w-24">Foco</th>
                  <th className="py-3.5 px-4">Atleta &amp; Objetivo</th>
                  <th className="py-3.5 px-4">Planilha &amp; Adesão</th>
                  <th className="py-3.5 px-4">Último Treino / Sinal</th>
                  <th className="py-3.5 px-4 w-40">Nível Técnico</th>
                  <th className="py-3.5 px-4 text-right w-20">Índice</th>
                  <th className="py-3.5 px-4 text-right">Ações Rápidas</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {visibleItems.map((item) => {
                  const { athlete } = item;
                  const isSelected = selectedAthleteId === athlete.id;
                  return (
                    <tr
                      key={athlete.id}
                      className={`transition-colors ${
                        isSelected
                          ? isLight
                            ? 'bg-emerald-50/70'
                            : 'bg-emerald-950/25'
                          : isLight
                            ? 'hover:bg-slate-50/80'
                            : 'hover:bg-slate-800/40'
                      }`}
                    >
                      <td className="py-3.5 px-4">
                        <button
                          type="button"
                          onClick={() => setSelectedAthleteId(isSelected ? null : athlete.id)}
                          aria-pressed={isSelected}
                          className={`min-h-[40px] px-3 py-1.5 rounded-xl text-xs font-bold border inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${
                            isSelected
                              ? 'bg-emerald-600 border-emerald-600 text-white'
                              : isLight
                                ? 'bg-white border-slate-200 text-slate-700 hover:border-emerald-500'
                                : 'bg-slate-900 border-slate-700 text-slate-300 hover:border-emerald-500'
                          }`}
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          {isSelected ? 'Em foco' : 'Focar'}
                        </button>
                      </td>

                      <td className="py-3.5 px-4 max-w-[260px]">
                        <button
                          type="button"
                          onClick={() => setSelectedAthleteId(athlete.id)}
                          className="flex items-center gap-3 text-left min-w-0 w-full cursor-pointer group"
                        >
                          <AthletePhoto name={athlete.name} src={athlete.profilePhoto} className="w-10 h-10 rounded-xl" />
                          <div className="min-w-0">
                            <p className="font-black text-sm uppercase italic tracking-tight truncate group-hover:text-emerald-500 transition-colors">
                              {athlete.name}
                            </p>
                            <p className={`text-xs truncate ${muted}`}>
                              {item.goalLabel || athlete.email}
                            </p>
                          </div>
                        </button>
                      </td>

                      <td className="py-3.5 px-4">
                        <div className="space-y-0.5 text-xs tabular-nums">
                          <p className={`font-bold ${getPlanStatusColor(item)}`}>{item.planStatusLabel}</p>
                          <p className={muted}>
                            {item.adherenceRate !== null ? `${item.adherenceRate}% de adesão` : 'Aguardando prescrição'}
                            {item.readinessScore !== null ? ` · Prontidão ${item.readinessScore}/100` : ''}
                          </p>
                        </div>
                      </td>

                      <td className="py-3.5 px-4 max-w-[260px]">
                        <div className="space-y-0.5 text-xs">
                          {item.isAtRisk && item.alertReasons.length > 0 ? (
                            <p className="font-semibold text-amber-600 dark:text-amber-400 flex items-center gap-1.5 truncate">
                              <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                              <span className="truncate">{item.alertReasons[0]}</span>
                            </p>
                          ) : item.pendingFeedbackCount > 0 ? (
                            <p className="font-semibold text-violet-600 dark:text-violet-400 flex items-center gap-1.5">
                              <MessageSquare className="w-3.5 h-3.5 shrink-0" />
                              <span>
                                {item.pendingFeedbackCount}{' '}
                                {item.pendingFeedbackCount === 1 ? 'feedback pendente' : 'feedbacks pendentes'}
                              </span>
                            </p>
                          ) : null}

                          <p className={`truncate tabular-nums ${muted}`}>
                            {item.latestCompleted
                              ? `Último: ${formatShortBrDate(item.latestCompleted.date)} · ${item.latestCompleted.type}${
                                  item.latestCompleted.rpe != null ? ` · PSE ${item.latestCompleted.rpe}/10` : ''
                                }`
                              : 'Nenhum treino registrado ainda'}
                          </p>
                        </div>
                      </td>

                      <td className="py-3.5 px-4">
                        <div className="relative max-w-[150px]">
                          <select
                            aria-label={`Nível técnico de ${athlete.name}`}
                            value={athlete.experience || ''}
                            onChange={(e) => {
                              if (e.target.value) handleLevelChange(athlete.id, e.target.value as ExperienceLevel);
                            }}
                            className={`appearance-none w-full min-h-[40px] pl-3 pr-7 py-1.5 rounded-xl border text-xs font-bold cursor-pointer ${subtleBg}`}
                          >
                            {!athlete.experience && <option value="">Não informado</option>}
                            <option value="Iniciante">Iniciante</option>
                            <option value="Intermediário">Intermediário</option>
                            <option value="Avançado">Avançado</option>
                            <option value="Elite">Elite</option>
                          </select>
                          <ChevronDown className="w-3.5 h-3.5 absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none opacity-60" />
                        </div>
                      </td>

                      <td className="py-3.5 px-4 text-right">
                        <span className="text-base font-black text-emerald-600 dark:text-emerald-400 tabular-nums">
                          {athlete.metrics?.vdot || '--'}
                        </span>
                      </td>

                      <td className="py-3.5 px-4">
                        <div className="flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleOpenRoute(athlete.id, '/periodization')}
                            className="min-h-[40px] px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold whitespace-nowrap cursor-pointer"
                          >
                            Prescrever
                          </button>
                          <button
                            type="button"
                            onClick={() => handleOpenRoute(athlete.id, '/athlete-portal')}
                            className={`min-h-[40px] px-3 py-1.5 rounded-xl border text-xs font-bold whitespace-nowrap cursor-pointer ${
                              isLight ? 'border-slate-200 text-slate-700 hover:bg-slate-100' : 'border-slate-700 text-slate-200 hover:bg-slate-800'
                            }`}
                          >
                            Treinos
                          </button>
                          <button
                            type="button"
                            onClick={() => handleOpenRoute(athlete.id, '/achievements')}
                            title="Conquistas e Provas"
                            aria-label={`Conquistas de ${athlete.name}`}
                            className={`min-h-[40px] min-w-[40px] p-2 rounded-xl border flex items-center justify-center cursor-pointer ${
                              isLight ? 'border-slate-200 text-emerald-600 hover:bg-slate-100' : 'border-slate-700 text-emerald-400 hover:bg-slate-800'
                            }`}
                          >
                            <Trophy className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleEditClick(athlete)}
                            title="Editar Perfil"
                            aria-label={`Editar perfil de ${athlete.name}`}
                            className={`min-h-[40px] min-w-[40px] p-2 rounded-xl border flex items-center justify-center cursor-pointer ${
                              isLight ? 'border-slate-200 text-slate-600 hover:bg-slate-100' : 'border-slate-700 text-slate-300 hover:bg-slate-800'
                            }`}
                          >
                            <Edit2 className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={(e) => confirmDelete(e, athlete.id, athlete.name)}
                            title="Remover do Elenco"
                            aria-label={`Remover ${athlete.name}`}
                            className={`min-h-[40px] min-w-[40px] p-2 rounded-xl border flex items-center justify-center text-red-500 cursor-pointer ${
                              isLight ? 'border-slate-200 hover:bg-red-50' : 'border-slate-700 hover:bg-red-950/30'
                            }`}
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
};

export default Athletes;
