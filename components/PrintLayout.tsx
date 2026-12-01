
import React from 'react';
import { Athlete, TrainingWeek, TrainingPace } from '../types';
import { calculateDanielsSprintsByPaces } from '../utils/calculations';
import { parseDateString, formatWeekDateRange, getWorkoutDate, formatWorkoutDateShort } from '../utils/time';
import { formatStructuredWorkoutSummary, formatStructuredWorkoutFullDescription } from '../utils/workoutParser';

export const LBSportsLogo = () => (
  <div className="flex items-center gap-4">
     <div className="w-14 h-14 logo-box bg-[#020617] p-0 rounded-xl shadow-lg border border-emerald-500/30 flex items-center justify-center overflow-hidden">
       <img src="/logo.png?v=11" alt="ProRun Logo" className="w-full h-full object-cover rounded-xl" referrerPolicy="no-referrer" />
    </div>
    <div>
      <h1 className="text-xl font-black tracking-tighter text-slate-900 leading-none italic uppercase">
        PRORUN <span className="text-emerald-600 font-extrabold">LB</span>
      </h1>
      <p className="text-[8px] font-black uppercase tracking-[0.2em] text-emerald-600 mt-1">Prof. Leandro Barbosa</p>
    </div>
  </div>
);

interface PrintLayoutProps {
  athlete: Athlete;
  plan: TrainingWeek[];
  paces: TrainingPace[];
  goal: string; 
  totalWeeks?: number;
  startDate?: string;
}

export const PrintLayout: React.FC<PrintLayoutProps> = ({ athlete, plan, paces, goal, totalWeeks, startDate }) => {
  const daysOrder = ['Segunda-feira', 'Terça-feira', 'Quarta-feira', 'Quinta-feira', 'Sexta-feira', 'Sábado', 'Domingo'];

  const getFullWeek = (workouts: any[]) => {
    return daysOrder.map(dayName => {
      const found = (workouts || []).find(w => 
        w.day.toLowerCase().includes(dayName.split('-')[0].toLowerCase())
      );
      if (found) return found;
      return { day: dayName, type: 'Descanso', customDescription: 'Descanso total (Day Off).', distance: 0 };
    });
  };

  const getZoneColors = (zone: string) => {
    switch (zone) {
      case 'Z1': return 'bg-emerald-500 text-white';
      case 'Z2': return 'bg-emerald-700 text-white';
      case 'Z3': return 'bg-amber-500 text-white';
      case 'Z4': return 'bg-red-600 text-white';
      case 'Z5': return 'bg-purple-600 text-white';
      default: return 'bg-slate-900 text-white';
    }
  };

  const getWorkoutCardStyle = (type?: string) => {
    switch (type) {
      case 'Regenerativo': return 'border-emerald-500 bg-emerald-50/30';
      case 'Longão': return 'border-emerald-600 bg-emerald-50/50';
      case 'Limiar': return 'border-amber-500 bg-amber-50/50';
      case 'Intervalado': return 'border-red-500 bg-red-50/50';
      case 'Maratona': return 'border-sky-500 bg-sky-50/50';
      case 'Velocidade': return 'border-purple-600 bg-purple-50/50';
      case 'Fortalecimento': return 'border-indigo-500 bg-indigo-50/30';
      case 'Natação': return 'border-sky-500 bg-sky-50/50';
      case 'Ciclismo': return 'border-orange-500 bg-orange-50/50';
      case 'Transição': return 'border-rose-500 bg-rose-50/50';
      case 'Prova': return 'border-amber-600 bg-amber-50/70 font-bold';
      case 'Descanso': return 'border-slate-200 bg-slate-50/50 opacity-40';
      default: return 'border-slate-200 bg-white';
    }
  };

  return (
    <div id="print-layout-root" className="bg-white w-full text-slate-900 font-sans p-6" style={{ width: '1200px', backgroundColor: '#ffffff', boxSizing: 'border-box' }}>
      <div className="flex justify-between items-end border-b-4 border-slate-950 pb-4 mb-6 bg-white">
        <LBSportsLogo />
        <div className="text-right">
          <h2 className="text-xl font-black uppercase italic tracking-tighter text-slate-900 leading-none">RELATÓRIO DE PERFORMANCE</h2>
          <p className="text-[10px] font-black uppercase text-emerald-600 mt-2">© 2025 LB SPORTS</p>
        </div>
      </div>

      <div className="grid grid-cols-12 bg-slate-950 text-white py-4 px-8 rounded-3xl mb-8 shadow-2xl overflow-hidden min-h-[90px]">
         <div className="col-span-3 flex flex-col items-center justify-center border-r border-white/10 px-2 text-center">
           <p className="text-[8px] uppercase font-black text-emerald-400 mb-1 tracking-[0.2em] opacity-80">Atleta</p>
           <p className="font-black text-[18px] italic uppercase tracking-tighter leading-tight w-full text-white break-words">{athlete.name}</p>
         </div>
         <div className="col-span-5 flex flex-col items-center justify-center border-r border-white/10 px-6 text-center">
           <p className="text-[8px] uppercase font-black text-emerald-400 mb-1 tracking-[0.2em] opacity-80">Estratégia do Ciclo (Meta Específica)</p>
           <p className="font-black text-[14px] italic uppercase text-slate-100 leading-tight w-full break-words">{goal || 'Objetivo de Performance'}</p>
         </div>
         <div className="col-span-4 flex items-center justify-center gap-8 px-4">
            <div className="text-center">
              <p className="text-[8px] uppercase font-black text-emerald-400 mb-1 tracking-[0.2em] opacity-80">Índice Aeróbico</p>
              <p className="font-black text-4xl leading-none italic text-emerald-400 tracking-tighter">{athlete.metrics.vdot}</p>
            </div>
            <div className="h-12 w-[1px] bg-white/10"></div>
            <div className="text-center">
              <p className="text-[8px] uppercase font-black text-emerald-400 mb-1 tracking-[0.2em] opacity-80">Ciclo Total</p>
              <p className="font-black text-4xl leading-none italic text-white tracking-tighter uppercase">{totalWeeks || plan.length}<span className="text-[12px] ml-1">Sem</span></p>
            </div>
         </div>
      </div>

      <div className="mb-8 grid grid-cols-5 gap-4 bg-white">
        {paces.map((p) => (
          <div key={p.zone} className="border-2 border-slate-100 rounded-[2rem] p-4 flex flex-col items-center justify-between bg-slate-50/20 shadow-lg min-h-[110px]">
            <div className="w-full flex items-center justify-between mb-2">
               <span className={`w-10 h-10 flex items-center justify-center rounded-xl font-black text-[13px] shadow-md text-center ${getZoneColors(p.zone)}`}>{p.zone}</span>
               <span className="text-[8px] font-black text-slate-400 uppercase italic tracking-widest">Ritmo Alvo</span>
            </div>
            <div className="flex-1 flex flex-col items-center justify-center py-2 w-full text-center">
              <div className="font-black text-[22px] text-slate-900 tracking-tighter italic leading-none mb-1">{p.minPace}-{p.maxPace}</div>
              <div className="text-[8px] font-black text-slate-500 uppercase italic leading-tight">{p.name}</div>
            </div>
            <div className="w-full mt-2 flex items-center justify-between border-t border-slate-200 pt-2">
               <span className="text-[8px] font-black text-red-600 italic">{p.heartRateRange}</span>
               <span className="text-[7px] font-black text-slate-400">{p.speedKmh} km/h</span>
            </div>
          </div>
        ))}
      </div>


      <div className="space-y-8 bg-white">
        {(plan || []).map((week, wIdx) => (
          <div key={wIdx} className="bg-white border-b-2 border-slate-100 pb-8 last:border-0">
            <div className="flex justify-between items-center mb-4 bg-white px-2">
               <div className="flex items-center gap-4">
                 <div className="bg-slate-900 text-white px-6 py-2 rounded-2xl font-black uppercase italic text-[12px] shadow-xl tracking-tighter min-w-[130px] flex justify-center items-center">SEMANA {week.weekNumber}</div>
                 <div className="text-[10px] font-black uppercase text-emerald-700 tracking-[0.2em] italic bg-emerald-50 px-5 py-2 rounded-xl border border-emerald-100 shadow-sm">{week.phase}</div>
                 {startDate && (
                   <div className="text-[9px] font-black uppercase text-slate-500 tracking-[0.1em] italic bg-slate-100 px-4 py-2 rounded-xl border border-slate-200">
                     📅 {formatWeekDateRange(week.calendarStartDate||startDate, week.calendarStartDate?0:week.weekNumber - 1)}
                   </div>
                 )}
               </div>
               <div className="text-right">
                  <span className="text-[10px] font-black text-slate-400 uppercase tracking-widest mr-2 italic">Volume Semanal:</span>
                  <span className="font-black text-2xl text-slate-900 italic tracking-tighter">{week.totalVolume || 0} KM</span>
               </div>
            </div>
            <div className="grid grid-cols-7 gap-3 bg-white">
              {getFullWeek(week.workouts).map((workout, idx) => (
                <div 
                  key={idx} 
                  className={`p-4 rounded-[2rem] h-full min-h-[200px] flex flex-col justify-between border-2 shadow-sm transition-all ${getWorkoutCardStyle(workout.type)}`}
                >
                   <div className="flex justify-between items-center mb-3">
                     <div className="flex flex-col">
                       <span className="text-[10px] font-black uppercase text-slate-400 tracking-[0.1em]">{workout.day.substring(0, 3)}</span>
                       {startDate && (
                         <span className="text-[8px] font-black text-emerald-600 italic">
                           {formatWorkoutDateShort(workout.date?parseDateString(workout.date):getWorkoutDate(startDate, week.weekNumber - 1, idx))}
                         </span>
                       )}
                     </div>
                     <span className="text-[8px] font-black uppercase px-3 py-1 rounded-lg bg-white border border-slate-200 text-slate-500 shadow-sm text-center">{workout.type?.substring(0, 3).toUpperCase() || 'TRN'}</span>
                   </div>
                   <div className="flex-1 flex flex-col items-center justify-center text-center px-1 py-2">
                     {(() => {
                       const validExercises = (workout.exercises || []).filter((ex: any) => ex && ex.name && ex.name.trim().length > 0);
                       const rawDesc = workout.customDescription || (workout.structuredWorkout ? formatStructuredWorkoutFullDescription(workout.structuredWorkout) : '');
                       // Se a descrição customizada for apenas a string automática "Fortalecimento: ..." gerada a partir dos exercícios, limpamos o prefixo redundante para exibir o card detalhado completo abaixo
                       const isAutoExerciseSummary = validExercises.length > 0 && rawDesc.startsWith('Fortalecimento:');
                       const cleanMainDesc = isAutoExerciseSummary ? 'Sessão de Fortalecimento & Educativos' : rawDesc;

                       return (
                         <>
                           {cleanMainDesc && (
                             <div className="text-[11px] leading-[1.4] font-black text-slate-800 italic break-words whitespace-pre-wrap text-center w-full">
                               {cleanMainDesc}
                             </div>
                           )}

                           {workout.structuredWorkout && (
                             <div className="mt-2 flex flex-col items-center gap-1 w-full">
                               <span className="text-[8px] font-black px-2 py-0.5 bg-blue-100/90 text-blue-900 rounded-lg uppercase italic border border-blue-200 text-center leading-tight break-words">
                                 ⚡ {formatStructuredWorkoutSummary(workout.structuredWorkout)}
                               </span>
                             </div>
                           )}

                           {validExercises.length > 0 && (
                             <div className="mt-2.5 w-full text-left bg-purple-50/90 p-2.5 rounded-2xl border border-purple-200 text-[8.5px] text-purple-950 font-bold space-y-1.5 shadow-xs">
                               <span className="text-[8px] font-black uppercase text-purple-800 tracking-wider block border-b border-purple-200/70 pb-1">
                                 🏋️ Exercícios Detalhados ({validExercises.length}):
                               </span>
                               <div className="space-y-1.5">
                                 {validExercises.map((ex: any, exIdx: number) => {
                                   const setsReps = ex.sets && ex.reps
                                     ? `${ex.sets}x${ex.reps}`
                                     : ex.sets
                                     ? `${ex.sets} séries`
                                     : ex.reps
                                     ? `${ex.reps} reps`
                                     : '';
                                   const loadStr = ex.load && ex.load.trim() ? `Carga: ${ex.load.trim()}` : '';
                                   const metaParts = [setsReps, loadStr].filter(Boolean).join(' • ');

                                   return (
                                     <div key={ex.id || exIdx} className="leading-snug break-words whitespace-normal bg-white/80 p-1.5 rounded-lg border border-purple-100">
                                       <div className="font-black text-[9px] text-purple-950 break-words">
                                         {exIdx + 1}. {ex.name}
                                       </div>
                                       {metaParts && (
                                         <div className="text-[8px] font-extrabold text-purple-700 mt-0.5 break-words">
                                           {metaParts}
                                         </div>
                                       )}
                                       {ex.description && ex.description.trim() && (
                                         <div className="text-[8px] font-semibold italic text-slate-600 mt-0.5 break-words whitespace-pre-wrap">
                                           {ex.description.trim()}
                                         </div>
                                       )}
                                     </div>
                                   );
                                 })}
                               </div>
                             </div>
                           )}
                         </>
                       );
                     })()}
                   </div>
                   <div className="mt-3 pt-3 border-t border-slate-200/50 flex justify-center items-center">
                     {workout.distance && workout.distance > 0 ? (
                       <span className="text-[11px] font-black text-emerald-900 bg-emerald-50 px-4 py-1 rounded-xl border border-emerald-100 italic">{workout.distance} KM</span>
                     ) : (
                       <span className="text-[8px] font-black text-slate-300 italic uppercase">OFF</span>
                     )}
                   </div>
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>

      {/* Tabela de Tiros Progressivos */}
      <div className="mb-8 bg-white border-2 border-slate-100 rounded-[2rem] p-6 shadow-lg">
        <div className="flex justify-between items-center mb-4 border-b border-slate-100 pb-3">
          <div>
            <h3 className="text-sm font-black uppercase italic text-slate-900 tracking-tight flex items-center gap-2">
              👟 TABELA DE TIROS PROGRESSIVOS
            </h3>
            <p className="text-[9px] text-slate-400 font-bold uppercase italic">
              Tempos de passagem e velocidade média exata mapeados por nível atual (Índice: {athlete.metrics.vdot})
            </p>
          </div>
          <span className="bg-emerald-500 text-white text-[8px] font-black px-3 py-1 rounded-full uppercase tracking-widest italic">
            Ritmos por Nível
          </span>
        </div>

        <div className="grid grid-cols-2 gap-6">
          {/* Repetições (Velocidade - Z5) */}
          <div className="border border-purple-100 rounded-2xl p-4 bg-purple-50/10">
            <h4 className="text-[10px] font-black text-purple-700 bg-purple-50 px-3 py-1.5 rounded-lg inline-block uppercase italic mb-3">
              ⚡ TIROS DE REPETIÇÃO (Z5 - VELOCIDADE / R-PACE)
            </h4>
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-purple-100/50 text-[9px] font-black text-slate-400 uppercase tracking-widest italic">
                  <th className="py-2">Distância</th>
                  <th className="py-2 text-center">Tempo Alvo</th>
                  <th className="py-2 text-right">Velocidade Média</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-purple-100/30">
                {calculateDanielsSprintsByPaces(paces, athlete.metrics.vdot).map((s) => (
                  <tr key={s.distanceName} className="font-semibold text-slate-800">
                    <td className="py-2 font-black italic text-slate-900">{s.distanceName}</td>
                    <td className="py-2 text-center text-purple-700 font-extrabold text-[13px]">{s.repTime}</td>
                    <td className="py-2 text-right text-slate-500 font-bold text-[10px]">{s.repSpeed} ({s.repPace})</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Intervalados (Z4 - I-PACE) */}
          <div className="border border-red-100 rounded-2xl p-4 bg-red-50/10">
            <h4 className="text-[10px] font-black text-red-700 bg-red-50 px-3 py-1.5 rounded-lg inline-block uppercase italic mb-3">
              🏃‍♂️ TIROS INTERVALADOS (Z4 - INTERVALOS / I-PACE)
            </h4>
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-red-100/50 text-[9px] font-black text-slate-400 uppercase tracking-widest italic">
                  <th className="py-2">Distância</th>
                  <th className="py-2 text-center">Tempo Alvo</th>
                  <th className="py-2 text-right">Velocidade Média</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-red-100/30">
                {calculateDanielsSprintsByPaces(paces, athlete.metrics.vdot).map((s) => (
                  <tr key={s.distanceName} className="font-semibold text-slate-800">
                    <td className="py-2 font-black italic text-slate-900">{s.distanceName}</td>
                    <td className="py-2 text-center text-red-600 font-extrabold text-[13px]">{s.intTime}</td>
                    <td className="py-2 text-right text-slate-500 font-bold text-[10px]">{s.intSpeed} ({s.intPace})</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
};
