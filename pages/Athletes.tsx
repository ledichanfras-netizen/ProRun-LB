import {AthletePhoto} from '../components/AthletePhoto';
import React, { useState, useEffect } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useApp } from '../contexts/AppContext';
import { Athlete, ExperienceLevel } from '../types';
import { Plus, Search, Trash2, Edit2, CheckCircle, AlertTriangle, TrendingUp, ChevronDown } from 'lucide-react';

const Athletes: React.FC = () => {
  const { athletes, updateAthlete, deleteAthlete, setSelectedAthleteId, selectedAthleteId, getAthleteMetrics } = useApp();
  const location = useLocation();
  const navigate = useNavigate();

  // Filter tab state ('all' or 'risk')
  const [filterTab, setFilterTab] = useState<'all' | 'risk'>('all');
  
  // Sync filter tab with URL query parameter or router state
  useEffect(() => {
    const isRisk = new URLSearchParams(location.search).get('filter') === 'risk' || location.state?.filter === 'risk';
    if (isRisk) {
      setFilterTab('risk');
    } else {
      setFilterTab('all');
    }
  }, [location]);
  
  // Search State
  const [searchTerm, setSearchTerm] = useState('');
  const [isSearchFocused, setIsSearchFocused] = useState(false);

  // Delete Modal State
  const [deleteModal, setDeleteModal] = useState<{ isOpen: boolean; id: string | null; name: string }>({ isOpen: false, id: null, name: '' });

  // Filter Athletes (taking into account both searchTerm and risk-filter)
  const filteredAthletes = athletes.filter(a => {
    const matchesSearch = a.name.toLowerCase().includes(searchTerm.toLowerCase()) || 
      a.email.toLowerCase().includes(searchTerm.toLowerCase());
      
    if (filterTab === 'risk') {
      const isAtRisk = getAthleteMetrics ? (getAthleteMetrics(a.id).completionRate < 50) : false;
      return matchesSearch && isAtRisk;
    }
    return matchesSearch;
  }).sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));

  const handleEditClick = (athlete: Athlete) => {
    navigate(`/athletes/${athlete.id}/edit`);
  };

  const confirmDelete = (e: React.MouseEvent, id: string, name: string) => {
    e.stopPropagation();
    setDeleteModal({ isOpen: true, id, name });
  };

  const executeDelete = async () => {
    if (deleteModal.id) {
      await deleteAthlete(deleteModal.id);
      setDeleteModal({ isOpen: false, id: null, name: '' });
    }
  };

  const handleLevelChange = (athleteId: string, level: ExperienceLevel) => {
    updateAthlete(athleteId, { experience: level });
  };

  return (
    <div className="space-y-6 relative animate-fade-in custom-scrollbar">
      {deleteModal.isOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 dark:bg-black/50 backdrop-blur-sm p-4">
          <div className="bg-white dark:bg-slate-900 rounded-[2rem] shadow-2xl p-8 max-w-md w-full animate-fade-in-up border-l-8 border-red-500">
             <div className="flex items-center gap-4 text-red-600 dark:text-red-400 mb-6">
               <div className="bg-red-50 dark:bg-red-950/30 p-3 rounded-2xl"><AlertTriangle className="w-8 h-8" /></div>
               <h3 className="text-2xl font-black uppercase italic tracking-tighter">Excluir Atleta?</h3>
             </div>
             <p className="text-slate-600 dark:text-slate-400 mb-2 font-medium italic">Você está prestes a remover permanentemente:</p>
             <p className="font-black text-xl text-slate-900 dark:text-white mb-8 uppercase italic tracking-tighter">{deleteModal.name}</p>
             <div className="flex gap-4 justify-end">
               <button onClick={() => setDeleteModal({ isOpen: false, id: null, name: '' })} className="px-6 py-3 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 font-black text-xs uppercase tracking-widest italic">CANCELAR</button>
               <button onClick={executeDelete} className="px-8 py-3 bg-red-600 text-white rounded-2xl hover:bg-red-700 font-black text-xs uppercase shadow-xl tracking-widest italic flex items-center gap-2">
                 <Trash2 className="w-4 h-4" /> CONFIRMAR EXCLUSÃO
               </button>
             </div>
          </div>
        </div>
      )}

      <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-6">
        <div>
          <h1 className="text-3xl font-black text-slate-900 dark:text-white uppercase italic tracking-tighter">Gestão de Atletas</h1>
          <p className="text-slate-600 dark:text-slate-300 font-medium">Controle biométrico e acesso dos atletas.</p>
        </div>
        <div className="flex gap-3 w-full md:w-auto">
          <button 
            onClick={() => navigate('/athletes/new')}
            className="flex-1 md:flex-none bg-emerald-600 hover:bg-emerald-700 text-white px-8 py-4 rounded-2xl flex items-center justify-center gap-2 font-black text-xs uppercase italic tracking-widest shadow-xl shadow-emerald-500/20 transition-all hover:scale-105"
          >
            <Plus className="w-4 h-4" /> NOVO ATLETA
          </button>
        </div>
      </div>

      <div className="relative group">
        <Search className="absolute left-4 top-1/2 transform -translate-y-1/2 text-slate-400 w-5 h-5 group-focus-within:text-emerald-500 transition-colors" />
        <input 
          type="text" 
          placeholder="PESQUISAR POR NOME OU EMAIL..." 
          className="w-full pl-12 pr-4 py-5 rounded-[1.5rem] border border-slate-200 dark:border-white/5 bg-white dark:bg-slate-900 shadow-lg focus:ring-4 focus:ring-emerald-500/10 outline-none font-bold text-sm tracking-tight italic text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-slate-500"
          value={searchTerm}
          onChange={(e) => setSearchTerm(e.target.value)}
          onFocus={() => setIsSearchFocused(true)}
          onBlur={() => setTimeout(() => setIsSearchFocused(false), 200)}
        />
        
        {isSearchFocused && athletes.length > 0 && (
          <div className="absolute top-full left-0 right-0 mt-2 bg-white dark:bg-slate-900 rounded-2xl shadow-2xl border border-slate-200 dark:border-white/5 z-40 max-h-60 overflow-y-auto custom-scrollbar animate-fade-in">
            <div className="p-2">
              {[...athletes].sort((a, b) => a.name.localeCompare(b.name)).map(athlete => (
                <button
                  key={athlete.id}
                  onClick={() => {
                    setSearchTerm(athlete.name);
                    setIsSearchFocused(false);
                  }}
                  className="w-full text-left p-3 hover:bg-emerald-500/10 rounded-xl transition-colors flex items-center gap-3 group"
                >
                  <div className="w-8 h-8 bg-slate-100 dark:bg-white/5 rounded-lg flex items-center justify-center text-[10px] font-black text-slate-600 dark:text-slate-400 group-hover:bg-emerald-500/20 group-hover:text-emerald-500 transition-colors">
                    <AthletePhoto name={athlete.name} src={athlete.profilePhoto} className="w-full h-full"/>
                  </div>
                  <div>
                    <p className="text-xs font-black text-slate-900 dark:text-white uppercase italic tracking-tighter">{athlete.name}</p>
                    <p className="text-[9px] text-slate-500 font-bold">{athlete.email}</p>
                  </div>
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Filtros por Categoria de Engajamento */}
      <div className="flex items-center gap-2 bg-slate-100 dark:bg-slate-900/60 p-1.5 rounded-2xl border border-slate-200 dark:border-white/5 w-fit">
        <button
          onClick={() => setFilterTab('all')}
          className={`px-5 py-2.5 rounded-xl text-[10px] font-black uppercase italic tracking-widest transition-all ${
            filterTab === 'all'
              ? 'bg-emerald-600 text-white shadow-lg shadow-emerald-500/20'
              : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
          }`}
        >
          Todos ({athletes.length})
        </button>
        <button
          onClick={() => setFilterTab('risk')}
          className={`px-5 py-2.5 rounded-xl text-[10px] font-black uppercase italic tracking-widest transition-all gap-2 flex items-center ${
            filterTab === 'risk'
              ? 'bg-red-600 text-white shadow-lg shadow-red-500/20'
              : 'text-slate-500 dark:text-slate-400 hover:text-red-500'
          }`}
        >
          <AlertTriangle className="w-3.5 h-3.5" />
          Em Risco ({athletes.filter(a => getAthleteMetrics ? (getAthleteMetrics(a.id).completionRate < 50) : false).length})
        </button>
      </div>

      <div className="bg-white dark:bg-slate-900/50 rounded-[2rem] shadow-2xl border border-slate-200 dark:border-white/5 overflow-hidden">
        <div className="overflow-x-auto custom-scrollbar">
          <table className="w-full text-left border-collapse min-w-[800px]">
            <thead>
              <tr className="bg-slate-50 dark:bg-white/5 text-slate-500 dark:text-slate-400 text-[10px] font-black uppercase tracking-widest border-b border-slate-200 dark:border-white/5">
                <th className="p-6 text-center w-20">Sel.</th>
                <th className="p-6">Identificação</th>
                <th className="p-6">Nível Técnico (Trocar)</th>
                <th className="p-6">Biometria</th>
                <th className="p-6">Índice Aeróbico</th>
                <th className="p-6 text-center">Ações</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-white/5">
              {filteredAthletes.map((athlete) => (
                <tr key={athlete.id} className={`hover:bg-slate-50 dark:hover:bg-white/5 transition-colors group ${selectedAthleteId === athlete.id ? 'bg-emerald-500/10' : ''}`}>
                  <td className="p-6 text-center">
                    <button 
                      onClick={() => setSelectedAthleteId(athlete.id)}
                      className={`p-3 rounded-xl transition shadow-sm ${selectedAthleteId === athlete.id ? 'bg-emerald-600 text-white shadow-emerald-500/20 scale-110' : 'bg-slate-100 dark:bg-white/5 text-emerald-600 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-500/10 border border-slate-200 dark:border-white/10'}`} 
                      title="Selecionar para Trabalho"
                    >
                      <CheckCircle className="w-5 h-5" />
                    </button>
                  </td>
                  <td className="p-6">
                    <div className="flex items-center gap-4">
                       <div className="w-10 h-10 bg-emerald-500 rounded-xl flex items-center justify-center text-white font-black italic text-sm shadow-md shadow-emerald-500/20">
                          <AthletePhoto name={athlete.name} src={athlete.profilePhoto} className="w-full h-full"/>
                       </div>
                       <div>
                          <div className="font-black text-slate-900 dark:text-white uppercase italic tracking-tighter flex flex-wrap items-center gap-2">
                            <span>{athlete.name}</span>
                            {getAthleteMetrics && (
                              getAthleteMetrics(athlete.id).completionRate < 50 ? (
                                <span className="inline-flex items-center gap-1 bg-red-500/10 text-red-600 dark:text-red-400 text-[8px] font-black uppercase px-2 py-0.5 rounded border border-red-500/20 italic tracking-wider">
                                  <AlertTriangle className="w-2.5 h-2.5" /> EM RISCO ({getAthleteMetrics(athlete.id).completionRate.toFixed(0)}%)
                                </span>
                              ) : (
                                <span className="inline-flex items-center gap-1 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 text-[8px] font-black uppercase px-2 py-0.5 rounded border border-emerald-500/20 italic tracking-wider">
                                  {getAthleteMetrics(athlete.id).completionRate.toFixed(0)}% Adesão
                                </span>
                              )
                            )}
                          </div>
                          <div className="text-[10px] text-slate-500 font-bold lowercase">{athlete.email}</div>
                       </div>
                    </div>
                  </td>
                  <td className="p-6">
                    <div className="relative flex items-center max-w-[160px]">
                      <select 
                        className={`
                          appearance-none w-full px-4 py-2 pr-8 rounded-xl text-[10px] font-black uppercase italic tracking-widest border transition-all cursor-pointer outline-none focus:ring-2 focus:ring-emerald-500 shadow-sm
                          ${athlete.experience === 'Elite' ? 'bg-purple-500/15 text-purple-800 dark:text-purple-300 border-purple-500/30' : 
                            athlete.experience === 'Avançado' ? 'bg-blue-500/15 text-blue-800 dark:text-blue-300 border-blue-500/30' : 
                            athlete.experience === 'Intermediário' ? 'bg-emerald-500/15 text-emerald-800 dark:text-emerald-300 border-emerald-500/30' : 
                            'bg-amber-500/15 text-amber-900 dark:text-amber-300 border-amber-500/40 font-bold'}
                        `}
                        value={athlete.experience}
                        onChange={(e) => handleLevelChange(athlete.id, e.target.value as ExperienceLevel)}
                      >
                        <option value="Iniciante" className="bg-white text-slate-900 dark:bg-slate-900 dark:text-white">Iniciante</option>
                        <option value="Intermediário" className="bg-white text-slate-900 dark:bg-slate-900 dark:text-white">Intermediário</option>
                        <option value="Avançado" className="bg-white text-slate-900 dark:bg-slate-900 dark:text-white">Avançado</option>
                        <option value="Elite" className="bg-white text-slate-900 dark:bg-slate-900 dark:text-white">Elite</option>
                      </select>
                      <ChevronDown className="w-3 h-3 absolute right-3 pointer-events-none text-slate-500 dark:text-slate-300 opacity-80" />
                    </div>
                  </td>
                  <td className="p-6 text-[11px] font-black text-slate-600 dark:text-slate-400 uppercase italic">
                    {athlete.age} anos • {athlete.weight}kg • {athlete.height}cm
                  </td>
                  <td className="p-6">
                    <div className="flex items-center gap-2">
                       <span className="text-xl font-black text-emerald-600 dark:text-emerald-400 italic tracking-tighter">{athlete.metrics.vdot}</span>
                       <TrendingUp className="w-3 h-3 text-emerald-500/50" />
                    </div>
                  </td>
                  <td className="p-6">
                    <div className="flex justify-center gap-3">
                      <a href="#/achievements" onClick={()=>setSelectedAthleteId(athlete.id)} className="p-3 text-emerald-600 dark:text-emerald-400 font-bold text-xs" title="Conquistas e Provas">🏅 Conquistas</a>
                      <button onClick={() => handleEditClick(athlete)} className="p-3 text-slate-500 hover:text-emerald-600 dark:hover:text-emerald-400 hover:bg-slate-100 dark:hover:bg-white/5 bg-slate-100 dark:bg-white/5 rounded-xl transition" title="Editar Perfil">
                        <Edit2 className="w-5 h-5" />
                      </button>
                      <button onClick={(e) => confirmDelete(e, athlete.id, athlete.name)} className="p-3 text-slate-500 hover:text-red-600 dark:hover:text-red-400 hover:bg-slate-100 dark:hover:bg-white/5 bg-slate-100 dark:bg-white/5 rounded-xl transition" title="Remover do Elenco">
                        <Trash2 className="w-5 h-5" />
                      </button>
                    </div>
                  </td>
                </tr>

              ))}
            </tbody>
          </table>
          {filteredAthletes.length === 0 && (
            <div className="py-20 text-center text-slate-500 font-black uppercase text-xs italic tracking-widest">
               Nenhum registro encontrado no elenco.
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default Athletes;
