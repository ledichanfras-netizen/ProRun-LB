
import React, { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { useApp } from '../contexts/AppContext';
import { calculateVO2, calculatePaces, calculateRacePredictions, calculateDanielsSprintsByPaces, calculateVelocidadesParciais } from '../utils/calculations';
import { TrainingPace, Assessment } from '../types';
import { getAppNow, getTodayDateString } from '../utils/time';
import { Calculator, Save, Activity, Heart, History, Info, X, Trash2, Edit2, AlertTriangle, RefreshCw, AlertCircle, Loader2, Download, TrendingUp, Medal, Eye } from 'lucide-react';
import { PrintLayout } from '../components/PrintLayout';
import { exportToImage } from '../utils/exporter';

const Assessments: React.FC = () => {
  const { athletes, selectedAthleteId, addNewAssessment, updateAssessment, deleteAssessment, updateAthlete, userRole } = useApp();
  
  const activeAthlete = athletes.find(a => a.id === selectedAthleteId);
  const isReadOnly = userRole === 'athlete';
  const portalRoot = document.getElementById('printable-portal');

  const getLocalDate = () => {
    return getTodayDateString();
  };

  const [testType, setTestType] = useState<'3k' | 'VO2_Lab' | 'TRF'>('3k');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [formDate, setFormDate] = useState(getLocalDate());
  const [formTime3k, setFormTime3k] = useState('');
  const [formTrfDistance, setFormTrfDistance] = useState<number>(5);
  const [formTrfTime, setFormTrfTime] = useState('');

  const [formVo2Max, setFormVo2Max] = useState<number | ''>('');
  const [formFcMax, setFormFcMax] = useState<number | ''>('');
  const [formFcThreshold, setFormFcThreshold] = useState<number | ''>('');

  const [calculatedVo2, setCalculatedVo2] = useState<number | null>(null);
  const [paces, setPaces] = useState<TrainingPace[]>([]);
  const [isEditingZones, setIsEditingZones] = useState(false);
  const [isSavingZones, setIsSavingZones] = useState(false);
  const [isSavingAssessment, setIsSavingAssessment] = useState(false);
  const [editablePaces, setEditablePaces] = useState<TrainingPace[]>([]);
  const [deleteModal, setDeleteModal] = useState<{ isOpen: boolean; id: string | null }>({ isOpen: false, id: null });
  const [isPreviewOpen, setIsPreviewOpen] = useState(false);
  const [vParcialDist, setVParcialDist] = useState<string>('all');

  // Monitora mudanças para recalcular zonas na hora (Simulação)
  useEffect(() => {
    if (activeAthlete && !isEditingZones) {
      // Prioridade: Valor do formulário (simulação) > Valor atual do atleta
      const vdotToUse = calculatedVo2 || activeAthlete.metrics.vdot || 30;
      const hrThresholdToUse = (formFcThreshold !== '' && formFcThreshold !== 0) ? Number(formFcThreshold) : (activeAthlete.metrics.fcThreshold || 0);
      const hrMaxToUse = (formFcMax !== '' && formFcMax !== 0) ? Number(formFcMax) : (activeAthlete.metrics.fcMax || 0);

      const updatedPaces = calculatePaces(vdotToUse, hrThresholdToUse, hrMaxToUse);
      setPaces(updatedPaces);
    }
  }, [calculatedVo2, formFcThreshold, formFcMax, activeAthlete, isEditingZones]);

  useEffect(() => {
    if (activeAthlete) {
      if (!editingId && formFcMax === '' && formFcThreshold === '') {
        setFormFcMax(activeAthlete.metrics.fcMax || '');
        setFormFcThreshold(activeAthlete.metrics.fcThreshold || '');
      }

      if (activeAthlete.customZones && activeAthlete.customZones.length > 0) {
        setPaces(activeAthlete.customZones);
      }
    } else {
      setPaces([]);
    }
  }, [activeAthlete, editingId]);

  const handleSimulate3k = (time: string) => {
    if (!time.includes(':') || time.length < 4) return;
    const vo2 = calculateVO2(time, 3);
    setCalculatedVo2(vo2);
  };

  const handleSimulateTrf = (time: string) => {
    if (!time.includes(':') || time.length < 4 || !formTrfDistance) return;
    const vo2 = calculateVO2(time, formTrfDistance);
    setCalculatedVo2(vo2);
  };

  useEffect(() => {
    if (testType === 'VO2_Lab' && formVo2Max) {
      setCalculatedVo2(Number(formVo2Max));
    }
  }, [formVo2Max, testType]);

  const handleSaveAssessment = async () => {
    if (isReadOnly || isSavingAssessment) return;
    if (!activeAthlete || !calculatedVo2) {
      alert('Preencha os dados do teste para calcular o Índice Aeróbico antes de salvar.');
      return;
    }

    setIsSavingAssessment(true);

    try {
      let resultValue = '';
      if (testType === '3k') resultValue = formTime3k;
      else if (testType === 'TRF') resultValue = `${formTrfTime} (${formTrfDistance}km)`;
      else resultValue = `${formVo2Max} ml/kg/min`;

      const assessmentData: Assessment = {
        id: editingId || crypto.randomUUID(), 
        date: formDate,
        type: testType,
        resultValue: resultValue,
        calculatedVdot: calculatedVo2, 
        vo2Max: testType === 'VO2_Lab' ? Number(formVo2Max) : undefined,
        fcMax: formFcMax ? Number(formFcMax) : activeAthlete.metrics.fcMax,
        fcThreshold: formFcThreshold ? Number(formFcThreshold) : activeAthlete.metrics.fcThreshold,
        distanceKm: testType === 'TRF' ? formTrfDistance : undefined,
      };
      
      if (editingId) {
        updateAssessment(activeAthlete.id, assessmentData);
      } else {
        addNewAssessment(activeAthlete.id, assessmentData);
      }
      
      handleCancelEdit();
    } catch (error: any) {
      console.error("Erro ao salvar avaliação:", error?.message || "Erro desconhecido");
      alert("Erro ao salvar. Verifique sua conexão e tente novamente.");
    } finally {
      // Garantimos que o botão saia do estado 'Salvando' independente do resultado
      setIsSavingAssessment(false);
    }
  };

  const handleEditHistory = (assessment: Assessment) => {
    setEditingId(assessment.id);
    setTestType(assessment.type);
    setFormDate(assessment.date);
    setCalculatedVo2(assessment.calculatedVdot);
    
    setFormFcMax(assessment.fcMax || '');
    setFormFcThreshold(assessment.fcThreshold || '');
    setFormVo2Max(assessment.vo2Max || '');

    if (assessment.type === '3k') {
      setFormTime3k(assessment.resultValue);
    } else if (assessment.type === 'TRF') {
      const parts = assessment.resultValue.split(' (');
      if (parts.length > 0) setFormTrfTime(parts[0]);
      if (assessment.distanceKm) setFormTrfDistance(assessment.distanceKm);
    }
    
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const confirmDelete = (e: React.MouseEvent, id: string) => {
    e.stopPropagation();
    setDeleteModal({ isOpen: true, id });
  };

  const executeDelete = async () => {
    if (activeAthlete && deleteModal.id) {
      try {
        await deleteAssessment(activeAthlete.id, deleteModal.id);
      } finally {
        setDeleteModal({ isOpen: false, id: null });
        // Limpar edição caso o registro deletado fosse o que estava sendo editado
        if (editingId === deleteModal.id) {
          handleCancelEdit();
        }
      }
    }
  };

  const handleStartZoneEdit = () => {
    setEditablePaces([...paces]);
    setIsEditingZones(true);
  };

  const handleRecalculateZones = () => {
    if (activeAthlete) {
      const recalculated = calculatePaces(
        activeAthlete.metrics.vdot,
        activeAthlete.metrics.fcThreshold,
        activeAthlete.metrics.fcMax
      );
      setEditablePaces(recalculated);
    }
  };

  const handleZoneChange = (index: number, field: keyof TrainingPace, value: string) => {
    const newPaces = [...editablePaces];
    newPaces[index] = { ...newPaces[index], [field]: value };
    setEditablePaces(newPaces);
  };

  const handleSaveZones = async () => {
    if (activeAthlete) {
      setIsSavingZones(true);
      try {
        await updateAthlete(activeAthlete.id, { customZones: editablePaces });
      } finally {
        setIsSavingZones(false);
        setIsEditingZones(false);
      }
    }
  };

  const handleResetZones = async () => {
    if (activeAthlete && window.confirm('Remover zonas personalizadas e voltar ao cálculo automático?')) {
      await updateAthlete(activeAthlete.id, { customZones: undefined });
      setIsEditingZones(false);
    }
  };

  const [exportLoading, setExportLoading] = useState(false);

  const handleDownloadImage = async () => {
    if (exportLoading || !activeAthlete) return;
    
    setExportLoading(true);
    try {
      await new Promise(resolve => setTimeout(resolve, 800));
      const success = await exportToImage('print-layout-root', `Zonas_${activeAthlete.name.replace(/\s+/g, '_')}`);
      if (success) console.log("Zonas exportadas");
    } catch (err: any) {
      console.error("Erro no download:", err?.message || "Erro desconhecido");
      alert("Erro ao gerar imagem.");
    } finally {
      setExportLoading(false);
    }
  };

  const handleCancelEdit = () => {
    setEditingId(null);
    setFormDate(getLocalDate());
    setFormTime3k('');
    setFormTrfTime('');
    setFormTrfDistance(5);
    setFormVo2Max('');
    setCalculatedVo2(null);
    if (activeAthlete) {
      setFormFcMax(activeAthlete.metrics.fcMax || '');
      setFormFcThreshold(activeAthlete.metrics.fcThreshold || '');
    }
  };

  const racePredictions = activeAthlete
    ? calculateRacePredictions(calculatedVo2 || activeAthlete.metrics.vdot || 30)
    : [];

  return (
    <div className="space-y-6 relative animate-fade-in custom-scrollbar">
      {activeAthlete && portalRoot && createPortal(
        <PrintLayout 
          athlete={activeAthlete} 
          plan={[]} 
          paces={paces} 
          goal="Zonas de Treinamento e Performance" 
          totalWeeks={0}
        />,
        portalRoot
      )}
      {deleteModal.isOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
          <div className="bg-white dark:bg-slate-900 rounded-3xl shadow-2xl p-6 max-w-sm w-full animate-fade-in-up border border-red-200 dark:border-red-500/30">
             <div className="flex items-center gap-3 text-red-600 dark:text-red-400 mb-3">
               <div className="bg-red-50 dark:bg-red-500/15 p-2.5 rounded-xl"><AlertTriangle className="w-5 h-5" /></div>
               <h3 className="text-lg font-black tracking-tight text-slate-900 dark:text-white">Excluir Avaliação?</h3>
             </div>
             <p className="text-slate-600 dark:text-slate-300 mb-6 text-sm">As métricas do atleta serão recalculadas com base no registro anterior.</p>
             <div className="flex gap-3 justify-end">
               <button type="button" onClick={() => setDeleteModal({ isOpen: false, id: null })} className="min-h-[44px] px-5 py-2 text-slate-600 dark:text-slate-300 font-bold text-xs rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 transition cursor-pointer">Cancelar</button>
               <button type="button" onClick={executeDelete} className="min-h-[44px] px-5 py-2 bg-red-600 text-white rounded-xl font-bold text-xs shadow-sm transition hover:bg-red-700 cursor-pointer">Confirmar</button>
             </div>
          </div>
        </div>
      )}

      {isPreviewOpen && activeAthlete && (
        <div className="fixed inset-0 z-50 flex flex-col justify-between bg-slate-950/95 backdrop-blur-md p-4 md:p-6 animate-fade-in">
          {/* Header do preview */}
          <div className="flex justify-between items-center bg-slate-900/60 p-4 rounded-3xl mb-4 border border-white/5 backdrop-blur">
            <div className="flex items-center gap-3">
              <div className="bg-emerald-950 p-2 rounded-xl border border-emerald-800/30">
                <Eye className="w-5 h-5 text-emerald-400" />
              </div>
              <div>
                <h3 className="text-white font-black text-sm uppercase italic tracking-tighter leading-none">PRÉ-VISUALIZAÇÃO DAS ZONAS</h3>
                <p className="text-[9px] text-slate-400 font-bold uppercase tracking-widest mt-1">Sua arte de treinamento gerada com exatidão científica</p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <button 
                onClick={handleDownloadImage}
                disabled={exportLoading}
                className="bg-emerald-500 hover:bg-emerald-600 font-black text-slate-950 px-4 py-2.5 rounded-xl text-[10px] uppercase italic tracking-wider flex items-center gap-2 transition disabled:opacity-50 shadow-lg shadow-emerald-500/20"
              >
                {exportLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Download className="w-4 h-4" />}
                {exportLoading ? 'GERANDO...' : 'Baixar JPEG de Alta Definição'}
              </button>
              <button 
                onClick={() => setIsPreviewOpen(false)}
                className="bg-white/10 hover:bg-white/20 text-white p-2.5 rounded-xl transition"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
          </div>
          
          {/* Corpo do preview com rolagem suave */}
          <div className="flex-1 overflow-auto rounded-3xl bg-slate-900/40 p-4 md:p-8 border border-white/5 flex justify-center items-start custom-scrollbar">
            <div className="min-w-[1240px] bg-white rounded-[2.5rem] shadow-2xl p-4 overflow-hidden border border-slate-100 flex justify-center items-center">
              <PrintLayout 
                athlete={activeAthlete} 
                plan={[]} 
                paces={paces} 
                goal="Zonas de Treinamento e Performance" 
                totalWeeks={0}
              />
            </div>
          </div>

          {/* Footer Informativo do preview */}
          <div className="mt-4 flex justify-between items-center text-slate-400 text-[10px] uppercase italic font-bold tracking-wider px-3 md:px-6">
            <span>Atleta: {activeAthlete.name}</span>
            <span>Índice Aeróbico: {activeAthlete.metrics.vdot}</span>
          </div>
        </div>
      )}

      <header className="flex flex-wrap justify-between items-center gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-black text-slate-900 dark:text-white tracking-tight">
            {isReadOnly ? 'Minhas Zonas de Treino' : 'Avaliações & Zonas'}
          </h1>
          <p className="text-slate-600 dark:text-slate-300 text-sm font-medium mt-1">
            {isReadOnly
              ? 'Seus ritmos ideais de rodagem, longão, limiar e tiros em linguagem simples.'
              : 'Avaliação aeróbica, zonas de ritmo e tabela de passagens.'}
          </p>
        </div>
        {activeAthlete && (
          <div className="flex flex-wrap items-center gap-2">
            <button 
              type="button"
              onClick={() => setIsPreviewOpen(true)}
              className="min-h-[44px] bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-200 border border-slate-200 dark:border-slate-700 px-4 py-2.5 rounded-xl font-bold flex items-center gap-2 hover:bg-slate-50 dark:hover:bg-slate-700 transition shadow-sm text-xs cursor-pointer"
            >
              <Eye className="w-4 h-4 text-emerald-500" />
              Visualizar
            </button>
            <button 
              type="button"
              onClick={handleDownloadImage}
              disabled={exportLoading}
              className="min-h-[44px] bg-emerald-600 hover:bg-emerald-700 text-white px-4 py-2.5 rounded-xl font-bold flex items-center gap-2 transition shadow-sm text-xs disabled:opacity-50 cursor-pointer"
            >
              {exportLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Download className="w-4 h-4" />}
              {exportLoading ? 'Gerando...' : 'Baixar Zonas (JPEG)'}
            </button>
          </div>
        )}
      </header>

      {activeAthlete && paces.length > 0 && (() => {
        const activeIndex = calculatedVo2 || activeAthlete.metrics.vdot || 30;
        const levelName = racePredictions[0]?.level || activeAthlete.experience;
        const z1 = paces.find((p) => p.zone === 'Z1');
        const z2 = paces.find((p) => p.zone === 'Z2');
        const z3 = paces.find((p) => p.zone === 'Z3');
        const z4 = paces.find((p) => p.zone === 'Z4');
        const z5 = paces.find((p) => p.zone === 'Z5');
        const pred5k = racePredictions.find((p) => p.distanceName === '5K');
        const pred10k = racePredictions.find((p) => p.distanceName === '10K');

        return (
          <section className="rounded-3xl border border-emerald-500/30 bg-white dark:bg-slate-900/80 p-5 sm:p-6 shadow-sm space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="text-xs font-bold text-emerald-600 dark:text-emerald-400">
                  Resumo Prático das Suas Zonas
                </p>
                <h2 className="text-lg font-black text-slate-900 dark:text-white tracking-tight">
                  Índice de Corrida {activeIndex} · {levelName}
                </h2>
              </div>
              {(pred5k || pred10k) && (
                <div className="flex flex-wrap items-center gap-4 text-xs font-bold text-slate-600 dark:text-slate-300 tabular-nums">
                  {pred5k && (
                    <span>
                      5K estimado: <strong className="text-slate-900 dark:text-white">{pred5k.estimatedTime}</strong>
                    </span>
                  )}
                  {pred10k && (
                    <span>
                      10K estimado: <strong className="text-emerald-600 dark:text-emerald-400">{pred10k.estimatedTime}</strong>
                    </span>
                  )}
                </div>
              )}
            </div>

            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
              <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 p-3.5">
                <p className="text-[11px] font-bold text-emerald-700 dark:text-emerald-400">Ritmo Leve (Z1)</p>
                <p className="text-lg font-black text-slate-900 dark:text-white tabular-nums mt-1">
                  {z1 ? `${z1.minPace} – ${z1.maxPace}` : '--'}
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">Rodagens e regenerativos</p>
              </div>
              <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 p-3.5">
                <p className="text-[11px] font-bold text-sky-700 dark:text-sky-400">Ritmo Longo (Z2)</p>
                <p className="text-lg font-black text-slate-900 dark:text-white tabular-nums mt-1">
                  {z2 ? `${z2.minPace} – ${z2.maxPace}` : '--'}
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">Longões e ritmo de prova</p>
              </div>
              <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 p-3.5">
                <p className="text-[11px] font-bold text-amber-700 dark:text-amber-400">Limiar (Z3)</p>
                <p className="text-lg font-black text-slate-900 dark:text-white tabular-nums mt-1">
                  {z3 ? `${z3.minPace} – ${z3.maxPace}` : '--'}
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">Ritmo forte controlado</p>
              </div>
              <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 p-3.5">
                <p className="text-[11px] font-bold text-rose-700 dark:text-rose-400">Tiros (Z4 / Z5)</p>
                <p className="text-lg font-black text-slate-900 dark:text-white tabular-nums mt-1">
                  {z4 ? `${z4.minPace}` : '--'}{z5 ? ` · ${z5.minPace}` : ''}
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">Intervalados e velocidade</p>
              </div>
            </div>
          </section>
        );
      })()}

      {!activeAthlete ? (
         <div className="bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-500/30 p-6 rounded-3xl flex items-center gap-4 shadow-sm">
            <AlertCircle className="h-7 w-7 text-emerald-600 dark:text-emerald-400 shrink-0" />
            <p className="text-sm text-emerald-800 dark:text-emerald-200 font-bold">Selecione um atleta no menu lateral para gerenciar as zonas.</p>
          </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="space-y-6">
            <div className={`bg-white dark:bg-slate-900/90 p-6 rounded-3xl shadow-sm border ${editingId ? 'border-emerald-500 ring-2 ring-emerald-500/20' : 'border-slate-200 dark:border-slate-800'}`}>
              <div className="flex justify-between items-start mb-4">
                <h2 className="text-lg font-black flex items-center gap-2 text-slate-900 dark:text-white tracking-tight">
                  <Calculator className="text-emerald-500 w-5 h-5" /> 
                  {isReadOnly ? 'Simulador' : editingId ? 'Editar Teste' : 'Novo Teste'}
                </h2>
                {editingId && (
                  <button type="button" onClick={handleCancelEdit} className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white transition cursor-pointer">
                    <X className="w-5 h-5" />
                  </button>
                )}
              </div>
              
              <div className="flex bg-slate-100 dark:bg-slate-950/70 p-1 rounded-xl mb-6 overflow-x-auto custom-scrollbar border border-slate-200/80 dark:border-slate-800">
                {['3k', 'TRF', 'VO2_Lab'].map(t => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => setTestType(t as any)}
                    className={`min-h-[40px] flex-1 py-2 px-2 text-[11px] font-bold rounded-lg transition whitespace-nowrap cursor-pointer ${
                      testType === t
                        ? 'bg-emerald-600 text-white shadow-sm'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    {t === '3k' ? 'Teste 3km' : t === 'TRF' ? 'TRF (Campo)' : 'Laboratório'}
                  </button>
                ))}
              </div>
              
              <div className="space-y-4">
                <div>
                  <label className="pro-label">Data</label>
                  <input type="date" disabled={isReadOnly || isSavingAssessment} className="pro-input w-full" value={formDate} onChange={(e) => setFormDate(e.target.value)} />
                </div>

                {testType === '3k' && (
                  <div className="animate-fade-in">
                    <label className="pro-label">Tempo 3km (MM:SS)</label>
                    <input type="text" placeholder="Ex: 12:30" disabled={isReadOnly || isSavingAssessment} className="pro-input w-full font-black text-xl tabular-nums" value={formTime3k} onChange={(e) => { setFormTime3k(e.target.value); if (e.target.value.length >= 4) handleSimulate3k(e.target.value); }} />
                  </div>
                )}

                {testType === 'TRF' && (
                  <div className="space-y-3 animate-fade-in">
                    <div>
                      <label className="pro-label">Distância (km)</label>
                      <input type="number" disabled={isReadOnly || isSavingAssessment} className="pro-input w-full tabular-nums" value={formTrfDistance === 0 ? '' : formTrfDistance} onFocus={e => e.target.select()} onChange={(e) => setFormTrfDistance(Number(e.target.value))} />
                    </div>
                    <div>
                      <label className="pro-label">Tempo Total (MM:SS)</label>
                      <input type="text" placeholder="Ex: 22:15" disabled={isReadOnly || isSavingAssessment} className="pro-input w-full font-black text-xl tabular-nums" value={formTrfTime} onChange={(e) => { setFormTrfTime(e.target.value); if (e.target.value.length >= 4) handleSimulateTrf(e.target.value); }} />
                    </div>
                  </div>
                )}

                {testType === 'VO2_Lab' && (
                  <div className="animate-fade-in">
                    <label className="pro-label">VO2Max (ml/kg/min)</label>
                    <input type="number" disabled={isReadOnly || isSavingAssessment} className="pro-input w-full font-black text-xl tabular-nums" value={formVo2Max === 0 ? '' : formVo2Max} onFocus={e => e.target.select()} onChange={(e) => setFormVo2Max(Number(e.target.value))} />
                  </div>
                )}

                <div className="pt-4 border-t border-slate-200 dark:border-slate-800">
                  <h3 className="text-[11px] font-bold text-emerald-600 dark:text-emerald-400 mb-3 flex items-center gap-1.5">
                    <Heart className="w-3.5 h-3.5" /> Frequência Cardíaca
                  </h3>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="pro-label">Máxima</label>
                      <input type="number" disabled={isReadOnly || isSavingAssessment} className="pro-input w-full tabular-nums" placeholder="bpm" value={formFcMax === 0 ? '' : formFcMax} onFocus={e => e.target.select()} onChange={(e) => setFormFcMax(e.target.value === '' ? '' : Number(e.target.value))} />
                    </div>
                    <div>
                      <label className="pro-label">Limiar (LTHR)</label>
                      <input type="number" disabled={isReadOnly || isSavingAssessment} className="pro-input w-full tabular-nums" placeholder="bpm" value={formFcThreshold === 0 ? '' : formFcThreshold} onFocus={e => e.target.select()} onChange={(e) => setFormFcThreshold(e.target.value === '' ? '' : Number(e.target.value))} />
                    </div>
                  </div>
                </div>

                {calculatedVo2 && (
                  <div className="bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-500/30 p-4 rounded-2xl text-center animate-fade-in mt-4">
                    <p className="text-[11px] text-emerald-700 dark:text-emerald-300 font-bold">Índice Aeróbico Calculado</p>
                    <p className="text-3xl font-black text-emerald-900 dark:text-white tabular-nums tracking-tight mt-0.5">{calculatedVo2}</p>
                  </div>
                )}

                {!isReadOnly && (
                  <button 
                    type="button"
                    onClick={handleSaveAssessment} 
                    disabled={!calculatedVo2 || isSavingAssessment} 
                    className="min-h-[48px] w-full text-white py-3.5 rounded-2xl font-bold text-xs shadow-sm transition flex justify-center items-center gap-2 disabled:opacity-30 bg-emerald-600 hover:bg-emerald-700 cursor-pointer"
                  >
                    {isSavingAssessment ? (
                      <><Loader2 className="w-4 h-4 animate-spin" /> Salvando...</>
                    ) : (
                      <><Save className="w-4 h-4"/> {editingId ? 'Atualizar Registro' : 'Salvar Registro'}</>
                    )}
                  </button>
                )}
              </div>
            </div>
          </div>

          <div className="lg:col-span-2 space-y-6 min-w-0">
            <div className="bg-white dark:bg-slate-900/90 border border-slate-200 dark:border-slate-800 rounded-3xl shadow-sm overflow-hidden flex flex-col">
              <div className="p-5 sm:p-6 border-b border-slate-100 dark:border-slate-800 flex justify-between items-center flex-wrap gap-4">
                <h2 className="font-black text-slate-900 dark:text-white tracking-tight flex items-center gap-2.5 text-lg sm:text-xl">
                  <Activity className="text-emerald-500 w-5 h-5" /> 
                  Zonas de Treinamento
                </h2>
                
                <div className="flex flex-wrap gap-2">
                   {isEditingZones ? (
                     <>
                        <button type="button" onClick={handleRecalculateZones} title="Sincronizar com Índice Aeróbico atual" className="min-h-[44px] px-4 py-2 bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 rounded-xl font-bold text-xs flex items-center gap-2 hover:bg-emerald-100 dark:hover:bg-emerald-500/25 transition border border-emerald-200 dark:border-emerald-500/30 cursor-pointer">
                          <RefreshCw className="w-3.5 h-3.5" /> Recalcular
                        </button>
                        <button type="button" onClick={handleResetZones} className="min-h-[44px] px-4 py-2 bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 rounded-xl font-bold text-xs hover:bg-slate-200 dark:hover:bg-slate-700 transition cursor-pointer">Padrão</button>
                        <button type="button" onClick={() => setIsEditingZones(false)} className="min-h-[44px] px-4 py-2 bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 rounded-xl font-bold text-xs hover:bg-slate-200 dark:hover:bg-slate-700 transition cursor-pointer">Cancelar</button>
                        <button type="button" onClick={handleSaveZones} disabled={isSavingZones} className="min-h-[44px] px-5 py-2 bg-emerald-600 text-white rounded-xl font-bold text-xs shadow-sm flex items-center gap-2 hover:bg-emerald-700 transition cursor-pointer">
                          {isSavingZones ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />} Salvar Zonas
                        </button>
                     </>
                   ) : (
                     !isReadOnly && (
                       <button type="button" onClick={handleStartZoneEdit} className="min-h-[44px] px-5 py-2 bg-slate-900 dark:bg-emerald-600 text-white rounded-xl font-bold text-xs shadow-sm hover:bg-black dark:hover:bg-emerald-700 transition cursor-pointer">
                         Editar Zonas
                       </button>
                     )
                   )}
                </div>
              </div>
              
              <div className="overflow-x-auto custom-scrollbar">
                <table className="w-full text-left">
                  <thead>
                    <tr className="text-[11px] font-bold text-slate-500 dark:text-slate-400 bg-slate-50 dark:bg-slate-950/60 border-b border-slate-100 dark:border-slate-800">
                      <th className="p-4">Zona</th>
                      {!isEditingZones && <th className="p-4">Finalidade</th>}
                      <th className="p-4 text-center">Ritmo (Meta)</th>
                      <th className="p-4 text-center">FC (BPM)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {(isEditingZones ? editablePaces : paces).map((p, idx) => (
                      <tr key={p.zone} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition">
                        <td className="p-4">
                          <div className={`w-11 h-11 flex items-center justify-center rounded-2xl font-black text-base border
                            ${p.zone === 'Z1' ? 'bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-500/30' : 
                              p.zone === 'Z2' ? 'bg-sky-50 dark:bg-sky-500/15 text-sky-700 dark:text-sky-300 border-sky-200 dark:border-sky-500/30' :
                              p.zone === 'Z3' ? 'bg-amber-50 dark:bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-200 dark:border-amber-500/30' :
                              p.zone === 'Z4' ? 'bg-rose-50 dark:bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-500/30' :
                              'bg-purple-50 dark:bg-purple-500/15 text-purple-700 dark:text-purple-300 border-purple-200 dark:border-purple-500/30'}`}>
                            {p.zone}
                          </div>
                        </td>
                        {!isEditingZones && (
                          <td className="p-4">
                            <div className="font-bold text-slate-900 dark:text-white text-xs">{p.name}</div>
                            <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">{p.description}</div>
                          </td>
                        )}
                        <td className="p-4 text-center">
                          {isEditingZones ? (
                            <div className="flex items-center gap-1 justify-center">
                              <input 
                                className="w-16 p-2 border border-slate-200 dark:border-slate-700 rounded-lg text-xs font-bold text-center bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white outline-none focus:ring-1 focus:ring-emerald-500 tabular-nums"
                                value={p.minPace}
                                onChange={(e) => handleZoneChange(idx, 'minPace', e.target.value)}
                              />
                              <span className="text-slate-400">-</span>
                              <input 
                                className="w-16 p-2 border border-slate-200 dark:border-slate-700 rounded-lg text-xs font-bold text-center bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white outline-none focus:ring-1 focus:ring-emerald-500 tabular-nums"
                                value={p.maxPace}
                                onChange={(e) => handleZoneChange(idx, 'maxPace', e.target.value)}
                              />
                            </div>
                          ) : (
                            <span className="font-black text-slate-900 dark:text-white text-base sm:text-lg tabular-nums tracking-tight whitespace-nowrap">
                              {p.minPace} – {p.maxPace}
                            </span>
                          )}
                        </td>
                        <td className="p-4 text-center">
                          {isEditingZones ? (
                            <input 
                              className="w-full p-2 border border-slate-200 dark:border-slate-700 rounded-lg text-xs font-bold text-center bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white outline-none focus:ring-1 focus:ring-emerald-500 tabular-nums"
                              value={p.heartRateRange}
                              onChange={(e) => handleZoneChange(idx, 'heartRateRange', e.target.value)}
                            />
                          ) : (
                            <span className="inline-flex items-center gap-1.5 text-rose-600 dark:text-rose-400 text-xs font-bold tabular-nums whitespace-nowrap">
                              <Heart className="w-3.5 h-3.5" /> {p.heartRateRange && p.heartRateRange !== '---' ? p.heartRateRange : 'Definir FC'}
                            </span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Tabela de Velocidades Parciais por Intensidade */}
            {activeAthlete && (
              <div className="bg-white dark:bg-slate-900/90 border border-slate-200 dark:border-slate-800 rounded-3xl shadow-sm overflow-hidden p-5 sm:p-6 space-y-5">
                <div className="flex justify-between items-center flex-wrap gap-4 border-b border-slate-100 dark:border-slate-800 pb-4">
                  <div>
                    <h2 className="font-black text-slate-900 dark:text-white tracking-tight text-lg sm:text-xl">
                      Tabela de Velocidades Parciais (Intensidade de Tiros)
                    </h2>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                      Tempos de passagem e velocidade recomendada baseados na Velocidade Máxima Aeróbica (VMA).
                    </p>
                  </div>
                  <div className="flex items-center gap-1 bg-slate-100 dark:bg-slate-950/70 p-1 rounded-xl overflow-x-auto max-w-full border border-slate-200/70 dark:border-slate-800">
                    <button 
                      type="button"
                      onClick={() => setVParcialDist('all')} 
                      className={`min-h-[36px] px-3 py-1.5 rounded-lg text-[11px] font-bold transition whitespace-nowrap cursor-pointer ${vParcialDist === 'all' ? 'bg-slate-900 dark:bg-emerald-600 text-white shadow-sm' : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'}`}
                    >
                      Todas
                    </button>
                    {['100m', '200m', '300m', '400m', '500m', '600m', '800m', '1000m'].map(dist => (
                      <button 
                        key={dist}
                        type="button"
                        onClick={() => setVParcialDist(dist)} 
                        className={`min-h-[36px] px-3 py-1.5 rounded-lg text-[11px] font-bold transition whitespace-nowrap cursor-pointer tabular-nums ${vParcialDist === dist ? 'bg-emerald-600 text-white shadow-sm' : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'}`}
                      >
                        {dist}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-4">
                  {calculateVelocidadesParciais(calculatedVo2 || activeAthlete.metrics.vdot || 30)
                    .filter(distData => vParcialDist === 'all' || distData.distanceName === vParcialDist)
                    .map((distData) => (
                      <div key={distData.distanceName} className="border border-slate-200 dark:border-slate-800 rounded-2xl p-4 bg-slate-50/70 dark:bg-slate-950/60 transition-colors">
                        <div className="flex items-center justify-between flex-wrap gap-2 mb-3">
                          <span className="bg-emerald-600 text-white text-xs font-black px-3.5 py-1 rounded-lg tabular-nums">
                            {distData.distanceName}
                          </span>
                          <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">Passagens por Intensidade (% vVO2max)</span>
                        </div>

                        <div className="overflow-x-auto custom-scrollbar">
                          <table className="w-full text-center border-collapse min-w-[620px] table-fixed">
                            <thead>
                              <tr className="border-b border-slate-200 dark:border-slate-800">
                                <th className="pb-2 text-left text-[11px] font-bold text-slate-500 dark:text-slate-400 w-[88px] min-w-[88px]">Dados</th>
                                {distData.intensities.map(item => (
                                  <th key={item.percentage} className="pb-2 text-center text-[11px] font-bold text-slate-700 dark:text-slate-200 bg-slate-100/80 dark:bg-slate-900 rounded-lg py-1.5 px-0.5 min-w-[75px] w-[75px] tabular-nums">
                                    {item.percentage}
                                  </th>
                                ))}
                              </tr>
                            </thead>
                            <tbody>
                              <tr className="hover:bg-slate-100/60 dark:hover:bg-slate-800/40 transition">
                                <td className="py-2.5 text-left font-bold text-[11px] text-slate-500 dark:text-slate-400">
                                  Tempo
                                </td>
                                {distData.intensities.map(item => (
                                  <td key={item.percentage} className="py-2.5 px-0.5 text-center text-slate-900 dark:text-white font-black text-xs tabular-nums whitespace-nowrap">
                                    {item.timeStr}
                                  </td>
                                ))}
                              </tr>
                              <tr className="border-t border-slate-200/70 dark:border-slate-800 hover:bg-slate-100/60 dark:hover:bg-slate-800/40 transition">
                                <td className="py-2.5 text-left font-bold text-[11px] text-slate-500 dark:text-slate-400">
                                  Velocidade
                                </td>
                                {distData.intensities.map(item => (
                                  <td key={item.percentage} className="py-2.5 px-0.5 text-center text-slate-600 dark:text-slate-300 font-semibold text-[11px] tabular-nums whitespace-nowrap">
                                    {item.speedKmh}
                                  </td>
                                ))}
                              </tr>
                            </tbody>
                          </table>
                        </div>
                      </div>
                    ))}
                </div>
              </div>
            )}

            {/* Tabela de Tiros Progressivos */}
            {activeAthlete && (
              <div className="bg-white dark:bg-slate-900/90 border border-slate-200 dark:border-slate-800 rounded-3xl shadow-sm overflow-hidden p-5 sm:p-6 space-y-5">
                <div className="flex justify-between items-center flex-wrap gap-4 border-b border-slate-100 dark:border-slate-800 pb-4">
                  <div>
                    <h2 className="font-black text-slate-900 dark:text-white tracking-tight text-lg sm:text-xl">
                      Tabela de Ritmos para Tiros
                    </h2>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                      Tempos de passagem e velocidade recomendada para tiros de intensidade mapeados pelo seu nível atual.
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                  {/* Repetições (Z5 - Velocidade) */}
                  <div className="border border-purple-200 dark:border-purple-500/25 rounded-2xl p-4 bg-purple-50/40 dark:bg-purple-950/20">
                    <h3 className="text-xs font-black text-purple-700 dark:text-purple-300 mb-3">
                      Tiros de Repetição (Z5 · Velocidade)
                    </h3>
                    <div className="overflow-x-auto custom-scrollbar">
                      <table className="w-full text-left text-xs">
                        <thead>
                          <tr className="border-b border-purple-200/70 dark:border-purple-500/20 text-[11px] font-bold text-slate-500 dark:text-slate-400">
                            <th className="pb-2">Distância</th>
                            <th className="pb-2 text-center">Tempo Alvo</th>
                            <th className="pb-2 text-right">Velocidade</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-purple-200/50 dark:divide-purple-500/15">
                          {calculateDanielsSprintsByPaces(paces, calculatedVo2 || activeAthlete.metrics.vdot || 30).map((s) => (
                            <tr key={s.distanceName} className="font-semibold text-slate-700 dark:text-slate-200">
                              <td className="py-2.5 font-black text-slate-900 dark:text-white tabular-nums">{s.distanceName}</td>
                              <td className="py-2.5 text-center text-purple-700 dark:text-purple-300 font-black text-sm tabular-nums">{s.repTime}</td>
                              <td className="py-2.5 text-right text-slate-600 dark:text-slate-300 font-bold text-[11px] tabular-nums">{s.repSpeed} <span className="text-[10px] font-medium text-slate-500 dark:text-slate-400">({s.repPace})</span></td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>

                  {/* Intervalados (Z4 - Intervalos) */}
                  <div className="border border-rose-200 dark:border-rose-500/25 rounded-2xl p-4 bg-rose-50/40 dark:bg-rose-950/20">
                    <h3 className="text-xs font-black text-rose-700 dark:text-rose-300 mb-3">
                      Tiros Intervalados (Z4 · Limiar VO2)
                    </h3>
                    <div className="overflow-x-auto custom-scrollbar">
                      <table className="w-full text-left text-xs">
                        <thead>
                          <tr className="border-b border-rose-200/70 dark:border-rose-500/20 text-[11px] font-bold text-slate-500 dark:text-slate-400">
                            <th className="pb-2">Distância</th>
                            <th className="pb-2 text-center">Tempo Alvo</th>
                            <th className="pb-2 text-right">Velocidade</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-rose-200/50 dark:divide-rose-500/15">
                          {calculateDanielsSprintsByPaces(paces, calculatedVo2 || activeAthlete.metrics.vdot || 30).map((s) => (
                            <tr key={s.distanceName} className="font-semibold text-slate-700 dark:text-slate-200">
                              <td className="py-2.5 font-black text-slate-900 dark:text-white tabular-nums">{s.distanceName}</td>
                              <td className="py-2.5 text-center text-rose-600 dark:text-rose-400 font-black text-sm tabular-nums">{s.intTime}</td>
                              <td className="py-2.5 text-right text-slate-600 dark:text-slate-300 font-bold text-[11px] tabular-nums">{s.intSpeed} <span className="text-[10px] font-medium text-slate-500 dark:text-slate-400">({s.intPace})</span></td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* Projeções de Corrida & Análise de Desempenho por Distância */}
            {activeAthlete && (
              <div className="bg-white dark:bg-slate-900/90 border border-slate-200 dark:border-slate-800 rounded-3xl shadow-sm overflow-hidden p-5 sm:p-6 space-y-5">
                <div className="flex justify-between items-center flex-wrap gap-4 border-b border-slate-100 dark:border-slate-800 pb-4">
                  <div>
                    <h2 className="font-black text-slate-900 dark:text-white tracking-tight flex items-center gap-2.5 text-lg sm:text-xl">
                      <TrendingUp className="text-emerald-500 w-5 h-5" /> 
                      Projeções & Desempenho por Distância
                    </h2>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                      Estimativas baseadas no Índice de Corrida de {calculatedVo2 || activeAthlete.metrics.vdot || 30}.
                    </p>
                  </div>
                  <span className="text-xs font-black text-emerald-600 dark:text-emerald-400 tabular-nums">
                    Índice: {calculatedVo2 || activeAthlete.metrics.vdot || 30}
                  </span>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {racePredictions.map((pred) => (
                    <div key={pred.distanceName} className="bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 p-5 rounded-2xl hover:border-emerald-500/40 transition-all space-y-4">
                      <div className="flex justify-between items-center gap-2">
                        <div className="flex items-center gap-2">
                          <div className="bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 p-2 rounded-xl">
                            <Medal className="w-4 h-4" />
                          </div>
                          <span className="font-black text-slate-900 dark:text-white text-sm">{pred.distanceName}</span>
                        </div>
                        <span className="text-[11px] font-bold text-slate-600 dark:text-slate-300">
                          {pred.level}
                        </span>
                      </div>

                      <div className="space-y-1">
                        <p className="text-[11px] font-bold text-slate-500 dark:text-slate-400">Tempo Projetado</p>
                        <p className="text-2xl font-black text-slate-900 dark:text-white tabular-nums tracking-tight">{pred.estimatedTime}</p>
                      </div>

                      <div className="grid grid-cols-2 gap-4 pt-3 border-t border-slate-200 dark:border-slate-800 text-xs font-bold">
                        <div>
                          <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-0.5">Ritmo Alvo</p>
                          <p className="text-slate-900 dark:text-white font-extrabold tabular-nums">{pred.pace}</p>
                        </div>
                        <div>
                          <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-0.5">Velocidade</p>
                          <p className="text-slate-900 dark:text-white font-extrabold tabular-nums">{pred.speedKmh}</p>
                        </div>
                      </div>

                      <div className="bg-white dark:bg-slate-900 p-3 rounded-xl border border-slate-200 dark:border-slate-800 text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                        {pred.tip}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className="bg-white dark:bg-slate-900/90 border border-slate-200 dark:border-slate-800 rounded-3xl shadow-sm overflow-hidden">
                <div className="p-4 sm:p-5 border-b border-slate-100 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 font-bold text-slate-600 dark:text-slate-300 text-xs flex items-center gap-2">
                   <History className="w-4 h-4 text-emerald-500" /> Histórico de Evolução
                </div>
                <div className="max-h-72 overflow-y-auto custom-scrollbar">
                    <table className="w-full text-xs text-left">
                       <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                         {(activeAthlete.assessmentHistory || []).map((assessment) => (
                           <tr key={assessment.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors">
                             <td className="p-4 text-slate-600 dark:text-slate-300 font-semibold tabular-nums">{new Date(assessment.date).toLocaleDateString('pt-BR')}</td>
                             <td className="p-4 font-bold text-emerald-600 dark:text-emerald-400">{assessment.type === '3k' ? 'Teste 3km' : assessment.type}</td>
                             <td className="p-4 font-bold text-slate-800 dark:text-slate-200 tabular-nums">{assessment.resultValue}</td>
                             <td className="p-4 font-black text-slate-900 dark:text-white text-base tabular-nums">{assessment.calculatedVdot}</td>
                             {!isReadOnly && (
                               <td className="p-4 flex justify-end gap-2">
                                  <button 
                                    type="button"
                                    onClick={() => handleEditHistory(assessment)} 
                                    className="min-h-[44px] min-w-[44px] flex items-center justify-center bg-emerald-600 text-white rounded-xl hover:bg-emerald-700 transition-colors cursor-pointer" 
                                    title="Editar Avaliação"
                                    aria-label="Editar Avaliação"
                                  >
                                    <Edit2 className="w-4 h-4" />
                                  </button>
                                  <button 
                                    type="button"
                                    onClick={(e) => confirmDelete(e, assessment.id)} 
                                    className="min-h-[44px] min-w-[44px] flex items-center justify-center bg-red-600 text-white rounded-xl hover:bg-red-700 transition-colors cursor-pointer" 
                                    title="Excluir Avaliação"
                                    aria-label="Excluir Avaliação"
                                  >
                                    <Trash2 className="w-4 h-4" />
                                  </button>
                               </td>
                             )}
                           </tr>
                         ))}
                       </tbody>
                     </table>
                     {(activeAthlete.assessmentHistory || []).length === 0 && (
                       <div className="py-10 text-center text-slate-500 dark:text-slate-400 font-semibold text-xs">Sem histórico de testes registrados.</div>
                     )}
                </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default Assessments;
