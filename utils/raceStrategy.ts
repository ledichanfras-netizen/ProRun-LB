import type { TrainingPace } from '../types';

export interface BuildRaceStrategyInput {
  specificGoal?: string;
  raceDistance?: string;
  paces?: TrainingPace[];
}

export function inferRaceDistanceFromGoal(goalText?: string | null): string | null {
  if (!goalText) return null;
  const normalized = goalText
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');

  if (/\bironman\s*70\.?3\b|\b70\.?3\b|\bhalf\s*iron/.test(normalized)) return '70.3';
  if (/\bironman\b|\b3\.?8\s*k/.test(normalized)) return 'Ironman';
  if (/\btriathlon\s*olimpico\b|\btriatlo\s*olimpico\b/.test(normalized)) return 'Triathlon_Olimpico';
  if (/\btriathlon\s*short\b|\btriatlo\s*short\b|\btriathlon\s*sprint\b/.test(normalized)) return 'Triathlon_Short';
  if (/\bduathlon\s*olimpico\b|\bduatlo\s*olimpico\b/.test(normalized)) return 'Duathlon_Olimpico';
  if (/\bduathlon\s*sprint\b|\bduatlo\s*sprint\b/.test(normalized)) return 'Duathlon_Sprint';

  if (/\b100\s*k(?:m)?\b/.test(normalized)) return '100km';
  if (/\b80\s*k(?:m)?\b/.test(normalized)) return '80km';
  if (/\b50\s*k(?:m)?\b/.test(normalized)) return '50km';
  if (/\b42(?:[.,]195|[.,]2)?\s*k(?:m)?\b|\bmaratona\b/.test(normalized) && !/\bmeia\b/.test(normalized)) {
    return '42km';
  }
  if (/\b30\s*k(?:m)?\b/.test(normalized)) return '30km';
  if (/\b21(?:[.,]1|[.,]097)?\s*k(?:m)?\b|\bmeia\s*maratona\b|\bhalf\s*marathon\b/.test(normalized)) {
    return '21km';
  }
  if (/\b18\s*k(?:m)?\b/.test(normalized)) return '18km';
  if (/\b15\s*k(?:m)?\b/.test(normalized)) return '15km';
  if (/\b10\s*k(?:m)?\b/.test(normalized)) return '10km';
  if (/\b5\s*k(?:m)?\b/.test(normalized)) return '5km';

  return null;
}

function zonePace(paces: TrainingPace[] | undefined, zone: TrainingPace['zone'], fallback: string): string {
  const found = paces?.find((p) => p.zone === zone);
  if (!found || !found.minPace || !found.maxPace) return fallback;
  return `${found.minPace}–${found.maxPace}/km`;
}

export function buildDefaultRaceStrategy({
  specificGoal,
  raceDistance,
  paces,
}: BuildRaceStrategyInput): string {
  const goalLabel = specificGoal?.trim() || raceDistance || 'prova alvo';
  const distance = raceDistance || inferRaceDistanceFromGoal(goalLabel) || '10km';

  const z1 = zonePace(paces, 'Z1', 'Z1 (leve)');
  const z2 = zonePace(paces, 'Z2', 'Z2 (maratona)');
  const z3 = zonePace(paces, 'Z3', 'Z3 (limiar)');
  const z4 = zonePace(paces, 'Z4', 'Z4 (intervalado)');

  switch (distance) {
    case '5km':
      return `Estratégia para ${goalLabel}: largada firme, porém controlada no primeiro km próximo ao ritmo de limiar (${z3}) para evitar acúmulo precoce de lactato. Do km 1 ao km 4, estabilize o esforço em ${z4}, mantendo cadência alta e respiração ritmada. No último km, acelere progressivamente até o esforço máximo na chegada.`;
    case '10km':
      return `Estratégia para ${goalLabel}: inicie os primeiros 2–3 km de forma controlada em ${z3} para entrar no ritmo sem queimar reserva. Entre os km 3 e 8, sustente o pace estável de limiar (${z3}), controlando esforço em subidas e hidratação nos postos. Nos últimos 2 km, ataque progressivamente rumo à faixa de ${z4} se as pernas estiverem respondendo bem.`;
    case '15km':
      return `Estratégia para ${goalLabel}: saída disciplinada nos primeiros 3 km em ritmo aeróbio forte (${z2}). Do km 3 ao km 11, progrida para ritmo controlado entre ${z2} e ${z3}, mantendo hidratação regular a cada posto. Nos 4 km finais, busque fechamento forte próximo ao limiar (${z3}).`;
    case '18km':
      return `Estratégia para ${goalLabel}: mantenha os primeiros 5 km sob controle na faixa de ${z2}, priorizando economia de movimento. Do km 5 ao km 14, sustente ritmo constante entre ${z2} e ${z3} com hidratação fracionada (e 1 gel próximo ao km 8–10, se testado). Nos últimos 4 km, acelere de forma progressiva até a chegada.`;
    case '21km':
      return `Estratégia para ${goalLabel} (Meia Maratona): largada conservadora nos primeiros 4 km dentro de ${z2} para preservar glicogênio. Do km 4 ao km 16, construa velocidade de forma estável em transição ${z2}–${z3}, mantendo hidratação e reposição de carboidrato conforme testado nos longões (ex.: km 8 e km 14). Nos 5 km finais, acelere progressivamente até a meta em ${z3}.`;
    case '30km':
      return `Estratégia para ${goalLabel} (30 km): disciplina absoluta nos primeiros 10 km em ritmo de resistência (${z2}), evitando empolgação na largada. Do km 10 ao km 22, sustente ${z2} constante com hidratação em todos os postos e carboidrato a cada 35–40 min. Nos últimos 8 km, mantenha cadência firme e aumente o esforço apenas se a mecânica e a percepção de esforço permitirem.`;
    case '42km':
      return `Estratégia para ${goalLabel} (Maratona): controle rígido nos primeiros 5–10 km levemente acima do ritmo alvo em ${z2} — economizar energia no início é decisivo. Entre os km 10 e 30, mantenha ritmo constante em ${z2}, com hidratação frequente e reposição de carboidratos/eletrólitos a cada 30–40 min (protocolo já testado nos longões). Do km 30 ao km 35, concentre-se em manter postura e cadência; apenas nos últimos 7 km acelere progressivamente caso ainda haja reserva.`;
    case '50km':
    case '80km':
    case '100km':
      return `Estratégia para ${goalLabel} (Ultramaratona): primeira metade estritamente conservadora em esforço leve/aeróbio (${z1}–${z2}), caminhando nas subidas íngremes para poupar musculatura. Priorize alimentação sólida/gel, hidratação e sódio de forma regular a cada 30–45 min antes de sentir sede ou fome. No terço final, gerencie o esforço por percepção, mantendo constância mental e foco na conclusão segura.`;
    case 'Triathlon_Short':
    case 'Triathlon_Olimpico':
      return `Estratégia para ${goalLabel} (Triathlon): natação com saída limpa e ritmo estável para economizar energia na transição. No ciclismo, mantenha potência/esforço controlado com hidratação e carboidrato antes da T2. Na corrida, controle os primeiros 1–2 km para adaptar as pernas e depois sustente o ritmo alvo em ${z3}.`;
    case '70.3':
    case 'Ironman':
      return `Estratégia para ${goalLabel} (Longa Distância): natação relaxada sem forçar o primeiro quarto. No ciclismo, disciplina estrita de esforço aeróbio e nutrição contínua (água, eletrólitos e carboidrato) para chegar inteiro à T2. Na corrida, inicie conservador em ${z2} nos primeiros 3–5 km e administre hidratação/ritmo constante até o final.`;
    case 'Duathlon_Sprint':
    case 'Duathlon_Olimpico':
      return `Estratégia para ${goalLabel} (Duathlon): primeira corrida firme, porém controlada em ${z3} para não chegar saturado à T1. No ciclismo, mantenha esforço sustentável e aproveite para hidratar e alimentar. Na segunda corrida, controle o primeiro km após a bike e progrida gradualmente até o final.`;
    default:
      return `Estratégia para ${goalLabel}: inicie de forma controlada em ${z2}, estabilize o ritmo alvo no trecho intermediário com hidratação regular e acelere progressivamente no terço final conforme a resposta física.`;
  }
}
