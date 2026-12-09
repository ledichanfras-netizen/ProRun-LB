export type PainType = 'doms' | 'symptom';
export type PainSideMode = 'exact' | 'bilateral';
export type BodyView = 'front' | 'back';

export type PainRegionId =
  | 'neck'
  | 'chest'
  | 'abdomen'
  | 'upper_back'
  | 'lumbar'
  | 'shoulder_r'
  | 'shoulder_l'
  | 'arm_r'
  | 'arm_l'
  | 'hip_r'
  | 'hip_l'
  | 'quadriceps_r'
  | 'quadriceps_l'
  | 'knee_r'
  | 'knee_l'
  | 'shin_r'
  | 'shin_l'
  | 'ankle_foot_r'
  | 'ankle_foot_l'
  | 'glute_r'
  | 'glute_l'
  | 'hamstring_r'
  | 'hamstring_l'
  | 'popliteal_r'
  | 'popliteal_l'
  | 'calf_r'
  | 'calf_l'
  | 'achilles_r'
  | 'achilles_l'
  | 'plantar_r'
  | 'plantar_l'
  | 'general_legs';

export interface PainRegionMeta {
  id: PainRegionId;
  groupKey: string;
  label: string;
  shortLabel: string;
  side: 'center' | 'right' | 'left';
  pairId?: PainRegionId;
  category: 'muscular' | 'articular_tendon' | 'general';
  views: BodyView[];
}

export const PAIN_REGIONS: Record<PainRegionId, PainRegionMeta> = {
  neck: {
    id: 'neck',
    groupKey: 'neck',
    label: 'Pescoço / Cervical',
    shortLabel: 'Pescoço',
    side: 'center',
    category: 'muscular',
    views: ['front', 'back'],
  },
  chest: {
    id: 'chest',
    groupKey: 'chest',
    label: 'Peitoral',
    shortLabel: 'Peitoral',
    side: 'center',
    category: 'muscular',
    views: ['front'],
  },
  abdomen: {
    id: 'abdomen',
    groupKey: 'abdomen',
    label: 'Abdômen / Core',
    shortLabel: 'Abdômen',
    side: 'center',
    category: 'muscular',
    views: ['front'],
  },
  upper_back: {
    id: 'upper_back',
    groupKey: 'upper_back',
    label: 'Costas Altas / Trapézio',
    shortLabel: 'Dorsal',
    side: 'center',
    category: 'muscular',
    views: ['back'],
  },
  lumbar: {
    id: 'lumbar',
    groupKey: 'lumbar',
    label: 'Lombar / Coluna Baixa',
    shortLabel: 'Lombar',
    side: 'center',
    category: 'articular_tendon',
    views: ['back'],
  },
  shoulder_r: {
    id: 'shoulder_r',
    groupKey: 'shoulder',
    label: 'Ombro',
    shortLabel: 'Ombro',
    side: 'right',
    pairId: 'shoulder_l',
    category: 'articular_tendon',
    views: ['front', 'back'],
  },
  shoulder_l: {
    id: 'shoulder_l',
    groupKey: 'shoulder',
    label: 'Ombro',
    shortLabel: 'Ombro',
    side: 'left',
    pairId: 'shoulder_r',
    category: 'articular_tendon',
    views: ['front', 'back'],
  },
  arm_r: {
    id: 'arm_r',
    groupKey: 'arm',
    label: 'Braço / Antebraço',
    shortLabel: 'Braço',
    side: 'right',
    pairId: 'arm_l',
    category: 'muscular',
    views: ['front', 'back'],
  },
  arm_l: {
    id: 'arm_l',
    groupKey: 'arm',
    label: 'Braço / Antebraço',
    shortLabel: 'Braço',
    side: 'left',
    pairId: 'arm_r',
    category: 'muscular',
    views: ['front', 'back'],
  },
  hip_r: {
    id: 'hip_r',
    groupKey: 'hip',
    label: 'Quadril / Virilha',
    shortLabel: 'Quadril',
    side: 'right',
    pairId: 'hip_l',
    category: 'articular_tendon',
    views: ['front'],
  },
  hip_l: {
    id: 'hip_l',
    groupKey: 'hip',
    label: 'Quadril / Virilha',
    shortLabel: 'Quadril',
    side: 'left',
    pairId: 'hip_r',
    category: 'articular_tendon',
    views: ['front'],
  },
  quadriceps_r: {
    id: 'quadriceps_r',
    groupKey: 'quadriceps',
    label: 'Quadríceps / Coxa Ant.',
    shortLabel: 'Quadríceps',
    side: 'right',
    pairId: 'quadriceps_l',
    category: 'muscular',
    views: ['front'],
  },
  quadriceps_l: {
    id: 'quadriceps_l',
    groupKey: 'quadriceps',
    label: 'Quadríceps / Coxa Ant.',
    shortLabel: 'Quadríceps',
    side: 'left',
    pairId: 'quadriceps_r',
    category: 'muscular',
    views: ['front'],
  },
  knee_r: {
    id: 'knee_r',
    groupKey: 'knee',
    label: 'Joelho / Patelar',
    shortLabel: 'Joelho',
    side: 'right',
    pairId: 'knee_l',
    category: 'articular_tendon',
    views: ['front'],
  },
  knee_l: {
    id: 'knee_l',
    groupKey: 'knee',
    label: 'Joelho / Patelar',
    shortLabel: 'Joelho',
    side: 'left',
    pairId: 'knee_r',
    category: 'articular_tendon',
    views: ['front'],
  },
  shin_r: {
    id: 'shin_r',
    groupKey: 'shin',
    label: 'Canela / Tibial',
    shortLabel: 'Canela',
    side: 'right',
    pairId: 'shin_l',
    category: 'articular_tendon',
    views: ['front'],
  },
  shin_l: {
    id: 'shin_l',
    groupKey: 'shin',
    label: 'Canela / Tibial',
    shortLabel: 'Canela',
    side: 'left',
    pairId: 'shin_r',
    category: 'articular_tendon',
    views: ['front'],
  },
  ankle_foot_r: {
    id: 'ankle_foot_r',
    groupKey: 'ankle_foot',
    label: 'Tornozelo / Dorso do Pé',
    shortLabel: 'Tornozelo/Pé',
    side: 'right',
    pairId: 'ankle_foot_l',
    category: 'articular_tendon',
    views: ['front'],
  },
  ankle_foot_l: {
    id: 'ankle_foot_l',
    groupKey: 'ankle_foot',
    label: 'Tornozelo / Dorso do Pé',
    shortLabel: 'Tornozelo/Pé',
    side: 'left',
    pairId: 'ankle_foot_r',
    category: 'articular_tendon',
    views: ['front'],
  },
  glute_r: {
    id: 'glute_r',
    groupKey: 'glute',
    label: 'Glúteo / Piriforme',
    shortLabel: 'Glúteo',
    side: 'right',
    pairId: 'glute_l',
    category: 'muscular',
    views: ['back'],
  },
  glute_l: {
    id: 'glute_l',
    groupKey: 'glute',
    label: 'Glúteo / Piriforme',
    shortLabel: 'Glúteo',
    side: 'left',
    pairId: 'glute_r',
    category: 'muscular',
    views: ['back'],
  },
  hamstring_r: {
    id: 'hamstring_r',
    groupKey: 'hamstring',
    label: 'Posterior de Coxa',
    shortLabel: 'Post. Coxa',
    side: 'right',
    pairId: 'hamstring_l',
    category: 'muscular',
    views: ['back'],
  },
  hamstring_l: {
    id: 'hamstring_l',
    groupKey: 'hamstring',
    label: 'Posterior de Coxa',
    shortLabel: 'Post. Coxa',
    side: 'left',
    pairId: 'hamstring_r',
    category: 'muscular',
    views: ['back'],
  },
  popliteal_r: {
    id: 'popliteal_r',
    groupKey: 'popliteal',
    label: 'Posterior do Joelho',
    shortLabel: 'Post. Joelho',
    side: 'right',
    pairId: 'popliteal_l',
    category: 'articular_tendon',
    views: ['back'],
  },
  popliteal_l: {
    id: 'popliteal_l',
    groupKey: 'popliteal',
    label: 'Posterior do Joelho',
    shortLabel: 'Post. Joelho',
    side: 'left',
    pairId: 'popliteal_r',
    category: 'articular_tendon',
    views: ['back'],
  },
  calf_r: {
    id: 'calf_r',
    groupKey: 'calf',
    label: 'Panturrilha / Sóleo',
    shortLabel: 'Panturrilha',
    side: 'right',
    pairId: 'calf_l',
    category: 'muscular',
    views: ['back'],
  },
  calf_l: {
    id: 'calf_l',
    groupKey: 'calf',
    label: 'Panturrilha / Sóleo',
    shortLabel: 'Panturrilha',
    side: 'left',
    pairId: 'calf_r',
    category: 'muscular',
    views: ['back'],
  },
  achilles_r: {
    id: 'achilles_r',
    groupKey: 'achilles',
    label: 'Tendão de Aquiles',
    shortLabel: 'Aquiles',
    side: 'right',
    pairId: 'achilles_l',
    category: 'articular_tendon',
    views: ['back'],
  },
  achilles_l: {
    id: 'achilles_l',
    groupKey: 'achilles',
    label: 'Tendão de Aquiles',
    shortLabel: 'Aquiles',
    side: 'left',
    pairId: 'achilles_r',
    category: 'articular_tendon',
    views: ['back'],
  },
  plantar_r: {
    id: 'plantar_r',
    groupKey: 'plantar',
    label: 'Planta do Pé / Fascite',
    shortLabel: 'Planta do Pé',
    side: 'right',
    pairId: 'plantar_l',
    category: 'articular_tendon',
    views: ['back'],
  },
  plantar_l: {
    id: 'plantar_l',
    groupKey: 'plantar',
    label: 'Planta do Pé / Fascite',
    shortLabel: 'Planta do Pé',
    side: 'left',
    pairId: 'plantar_r',
    category: 'articular_tendon',
    views: ['back'],
  },
  general_legs: {
    id: 'general_legs',
    groupKey: 'general_legs',
    label: 'Fadiga de Perna Toda',
    shortLabel: 'Perna Toda',
    side: 'center',
    category: 'general',
    views: [],
  },
};

export interface QuickPainGroup {
  groupKey: string;
  label: string;
  rightId?: PainRegionId;
  leftId?: PainRegionId;
  centerId?: PainRegionId;
}

export const QUICK_PAIN_GROUPS: QuickPainGroup[] = [
  { groupKey: 'calf', label: 'Panturrilha / Sóleo', rightId: 'calf_r', leftId: 'calf_l' },
  { groupKey: 'shin', label: 'Canela / Tibial', rightId: 'shin_r', leftId: 'shin_l' },
  { groupKey: 'achilles', label: 'Tendão de Aquiles', rightId: 'achilles_r', leftId: 'achilles_l' },
  { groupKey: 'knee', label: 'Joelho / Patelar', rightId: 'knee_r', leftId: 'knee_l' },
  { groupKey: 'plantar', label: 'Planta do Pé / Fascite', rightId: 'plantar_r', leftId: 'plantar_l' },
  { groupKey: 'ankle_foot', label: 'Tornozelo / Dorso do Pé', rightId: 'ankle_foot_r', leftId: 'ankle_foot_l' },
  { groupKey: 'quadriceps', label: 'Quadríceps / Coxa Ant.', rightId: 'quadriceps_r', leftId: 'quadriceps_l' },
  { groupKey: 'hamstring', label: 'Posterior de Coxa', rightId: 'hamstring_r', leftId: 'hamstring_l' },
  { groupKey: 'glute', label: 'Glúteo / Piriforme', rightId: 'glute_r', leftId: 'glute_l' },
  { groupKey: 'hip', label: 'Quadril / Virilha', rightId: 'hip_r', leftId: 'hip_l' },
  { groupKey: 'lumbar', label: 'Lombar / Coluna Baixa', centerId: 'lumbar' },
  { groupKey: 'general_legs', label: 'Geral / Fadiga de Perna Toda', centerId: 'general_legs' },
];

export const ALL_PAIN_REGION_IDS = Object.keys(PAIN_REGIONS) as PainRegionId[];

export function isValidPainRegionId(value: string): value is PainRegionId {
  return Object.prototype.hasOwnProperty.call(PAIN_REGIONS, value);
}

export function togglePainRegion(
  currentIds: PainRegionId[],
  regionId: PainRegionId,
  sideMode: PainSideMode
): PainRegionId[] {
  const meta = PAIN_REGIONS[regionId];
  if (!meta) return currentIds;

  const currentSet = new Set(currentIds);

  if (sideMode === 'bilateral' && meta.pairId) {
    const hasPrimary = currentSet.has(regionId);
    const hasPair = currentSet.has(meta.pairId);
    if (hasPrimary && hasPair) {
      currentSet.delete(regionId);
      currentSet.delete(meta.pairId);
    } else {
      currentSet.add(regionId);
      currentSet.add(meta.pairId);
    }
    return Array.from(currentSet);
  }

  if (currentSet.has(regionId)) {
    currentSet.delete(regionId);
  } else {
    currentSet.add(regionId);
  }
  return Array.from(currentSet);
}

export function toggleQuickPainGroup(
  currentIds: PainRegionId[],
  group: QuickPainGroup,
  sideMode: PainSideMode
): PainRegionId[] {
  if (group.centerId) {
    return togglePainRegion(currentIds, group.centerId, 'exact');
  }
  if (!group.rightId || !group.leftId) return currentIds;

  if (sideMode === 'bilateral') {
    return togglePainRegion(currentIds, group.rightId, 'bilateral');
  }

  const currentSet = new Set(currentIds);
  const hasR = currentSet.has(group.rightId);
  const hasL = currentSet.has(group.leftId);
  if (hasR || hasL) {
    currentSet.delete(group.rightId);
    currentSet.delete(group.leftId);
  } else {
    currentSet.add(group.rightId);
    currentSet.add(group.leftId);
  }
  return Array.from(currentSet);
}

export interface PainBadge {
  key: string;
  label: string;
  regionIds: PainRegionId[];
}

export function getSelectedPainBadges(regionIds: PainRegionId[]): PainBadge[] {
  const selected = new Set(regionIds.filter(isValidPainRegionId));
  const consumed = new Set<PainRegionId>();
  const badges: PainBadge[] = [];

  for (const id of ALL_PAIN_REGION_IDS) {
    if (!selected.has(id) || consumed.has(id)) continue;
    const meta = PAIN_REGIONS[id];

    if (meta.pairId && selected.has(meta.pairId)) {
      consumed.add(id);
      consumed.add(meta.pairId);
      const pairMeta = PAIN_REGIONS[meta.pairId];
      const orderedPair =
        meta.side === 'right' ? [id, pairMeta.id] : [pairMeta.id, id];
      badges.push({
        key: `${meta.groupKey}_bilateral`,
        label: `${meta.label} (Bilateral)`,
        regionIds: orderedPair,
      });
    } else {
      consumed.add(id);
      const sideTag =
        meta.side === 'right' ? ' (D)' : meta.side === 'left' ? ' (E)' : '';
      badges.push({
        key: id,
        label: `${meta.label}${sideTag}`,
        regionIds: [id],
      });
    }
  }

  return badges;
}

export function formatPainSummary(
  regionIds: PainRegionId[],
  legacyFallback?: string
): string {
  const badges = getSelectedPainBadges(regionIds);
  if (badges.length > 0) {
    return badges.map((b) => b.label).join(', ');
  }
  if (legacyFallback && legacyFallback !== 'none') {
    return legacyFallback;
  }
  return '';
}

const LEGACY_MATCHERS: {
  pattern: RegExp;
  rightId?: PainRegionId;
  leftId?: PainRegionId;
  centerId?: PainRegionId;
}[] = [
  { pattern: /panturrilha|s[óo]leo|g[êe]meos/i, rightId: 'calf_r', leftId: 'calf_l' },
  { pattern: /canela|periostite|tibial/i, rightId: 'shin_r', leftId: 'shin_l' },
  { pattern: /aquiles|calc[âa]neo/i, rightId: 'achilles_r', leftId: 'achilles_l' },
  { pattern: /posterior\s+do\s+joelho|popl[íi]teo/i, rightId: 'popliteal_r', leftId: 'popliteal_l' },
  { pattern: /joelho|patelar|\btfl\b/i, rightId: 'knee_r', leftId: 'knee_l' },
  { pattern: /planta|fascite/i, rightId: 'plantar_r', leftId: 'plantar_l' },
  { pattern: /tornozelo|dorso\s+do\s+p[ée]|p[ée]s?\b|dedos/i, rightId: 'ankle_foot_r', leftId: 'ankle_foot_l' },
  { pattern: /quadr[íi]ceps|coxa\s+ant/i, rightId: 'quadriceps_r', leftId: 'quadriceps_l' },
  { pattern: /posterior\s+de\s+coxa|isquio/i, rightId: 'hamstring_r', leftId: 'hamstring_l' },
  { pattern: /gl[úu]teo|piriforme/i, rightId: 'glute_r', leftId: 'glute_l' },
  { pattern: /quadril|virilha|adutor/i, rightId: 'hip_r', leftId: 'hip_l' },
  { pattern: /lombar|coluna/i, centerId: 'lumbar' },
  { pattern: /costas\s+altas|dorsal|trap[ée]zio/i, centerId: 'upper_back' },
  { pattern: /peitoral/i, centerId: 'chest' },
  { pattern: /abd[ôo]men|core/i, centerId: 'abdomen' },
  { pattern: /pesco[çc]o|cervical/i, centerId: 'neck' },
  { pattern: /ombro/i, rightId: 'shoulder_r', leftId: 'shoulder_l' },
  { pattern: /bra[çc]o|antebra[çc]o/i, rightId: 'arm_r', leftId: 'arm_l' },
  { pattern: /geral|perna\s+toda/i, centerId: 'general_legs' },
];

export function parseLegacySorenessLocation(
  location?: string,
  explicitRegions?: string[]
): PainRegionId[] {
  if (Array.isArray(explicitRegions) && explicitRegions.length > 0) {
    const valid = explicitRegions.filter(isValidPainRegionId);
    if (valid.length > 0) return Array.from(new Set(valid));
  }

  if (!location || location === 'none') return [];

  const result = new Set<PainRegionId>();
  const chunks = location.split(',').map((s) => s.trim()).filter(Boolean);

  for (const chunk of chunks) {
    const wantsRight = /\(d\)/i.test(chunk);
    const wantsLeft = /\(e\)/i.test(chunk);

    for (const matcher of LEGACY_MATCHERS) {
      if (!matcher.pattern.test(chunk)) continue;
      if (matcher.centerId) {
        result.add(matcher.centerId);
        break;
      }
      if (wantsRight && !wantsLeft && matcher.rightId) {
        result.add(matcher.rightId);
      } else if (wantsLeft && !wantsRight && matcher.leftId) {
        result.add(matcher.leftId);
      } else {
        if (matcher.rightId) result.add(matcher.rightId);
        if (matcher.leftId) result.add(matcher.leftId);
      }
      break;
    }
  }

  return Array.from(result);
}

export function formatPainTypeLabel(
  painType?: PainType,
  variant: 'short' | 'full' = 'full'
): string {
  if (painType === 'symptom') {
    return variant === 'short' ? 'Sintoma / Alerta' : 'Dor Sintoma / Alerta';
  }
  if (painType === 'doms') {
    return variant === 'short' ? 'DOMS' : 'Dor Muscular Tardia (DOMS)';
  }
  return '';
}

export function hasArticularOrTendonRegion(regionIds: PainRegionId[]): boolean {
  return regionIds.some((id) => PAIN_REGIONS[id]?.category === 'articular_tendon');
}
