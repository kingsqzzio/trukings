export interface BotPersonality {
  id: string;
  name: string;
  archetype: string;
  trucoBluffRate: number;   // 0..1 frequency of bluffing Truco/Retruco with weak cards
  envidoBluffRate: number;  // 0..1 frequency of bluffing Envido / raises
  queryBluffRate: number;   // 0..1 frequency of lying/sandbagging in public queries
  slowPlayRate: number;     // 0..1 frequency of setting slow-play traps with Perico/monsters
  leyTendency: number;      // 0..1 frequency of hiding Flor A Ley or faking A Ley
  aggressionBias: number;   // threshold shift (-10 = ultra aggressive, +8 = patient sniper)
  courageOnDefense: number; // 0..1 willingness to call opponent bluffs with Quiero
}

export const BOT_PERSONALITIES: BotPersonality[] = [
  {
    id: 'el_catire',
    name: 'El Catire',
    archetype: 'Mentirosa Fría',
    trucoBluffRate: 0.36,
    envidoBluffRate: 0.30,
    queryBluffRate: 0.32,
    slowPlayRate: 0.42,
    leyTendency: 0.55,
    aggressionBias: -6,
    courageOnDefense: 0.34,
  },
  {
    id: 'dona_carmen',
    name: 'Doña Carmen',
    archetype: 'Maestra del Cebo',
    trucoBluffRate: 0.16,
    envidoBluffRate: 0.14,
    queryBluffRate: 0.28,
    slowPlayRate: 0.65,
    leyTendency: 0.68,
    aggressionBias: 4,
    courageOnDefense: 0.38,
  },
  {
    id: 'el_margariteno',
    name: 'El Margariteño',
    archetype: 'Guerrero del Resto',
    trucoBluffRate: 0.40,
    envidoBluffRate: 0.34,
    queryBluffRate: 0.25,
    slowPlayRate: 0.24,
    leyTendency: 0.45,
    aggressionBias: -9,
    courageOnDefense: 0.42,
  },
  {
    id: 'chamo_vidal',
    name: 'Chamo Vidal',
    archetype: 'Equilibrado Astuto',
    trucoBluffRate: 0.22,
    envidoBluffRate: 0.20,
    queryBluffRate: 0.18,
    slowPlayRate: 0.40,
    leyTendency: 0.50,
    aggressionBias: -2,
    courageOnDefense: 0.30,
  },
  {
    id: 'la_gocha',
    name: 'La Gocha',
    archetype: 'Francotiradora',
    trucoBluffRate: 0.12,
    envidoBluffRate: 0.10,
    queryBluffRate: 0.22,
    slowPlayRate: 0.52,
    leyTendency: 0.60,
    aggressionBias: 5,
    courageOnDefense: 0.26,
  },
  {
    id: 'el_llanero',
    name: 'El Llanero',
    archetype: 'Cazador de Flores',
    trucoBluffRate: 0.28,
    envidoBluffRate: 0.22,
    queryBluffRate: 0.20,
    slowPlayRate: 0.38,
    leyTendency: 0.72,
    aggressionBias: -4,
    courageOnDefense: 0.32,
  },
  {
    id: 'maracucho_pro',
    name: 'Maracucho Pro',
    archetype: 'Engañador de Envites',
    trucoBluffRate: 0.26,
    envidoBluffRate: 0.38,
    queryBluffRate: 0.35,
    slowPlayRate: 0.48,
    leyTendency: 0.42,
    aggressionBias: -5,
    courageOnDefense: 0.28,
  },
  {
    id: 'tio_simon',
    name: 'Tío Simón',
    archetype: 'Vieja Escuela',
    trucoBluffRate: 0.14,
    envidoBluffRate: 0.12,
    queryBluffRate: 0.15,
    slowPlayRate: 0.58,
    leyTendency: 0.62,
    aggressionBias: 3,
    courageOnDefense: 0.44,
  },
  {
    id: 'la_catira',
    name: 'La Catira',
    archetype: 'Reina del Retruco',
    trucoBluffRate: 0.42,
    envidoBluffRate: 0.24,
    queryBluffRate: 0.30,
    slowPlayRate: 0.30,
    leyTendency: 0.48,
    aggressionBias: -8,
    courageOnDefense: 0.36,
  },
  {
    id: 'el_turpial',
    name: 'El Turpial',
    archetype: 'Lector de Pinta',
    trucoBluffRate: 0.20,
    envidoBluffRate: 0.18,
    queryBluffRate: 0.26,
    slowPlayRate: 0.46,
    leyTendency: 0.44,
    aggressionBias: 0,
    courageOnDefense: 0.40,
  },
  {
    id: 'dona_alba',
    name: 'Doña Alba',
    archetype: 'Sombra Silenciosa',
    trucoBluffRate: 0.18,
    envidoBluffRate: 0.15,
    queryBluffRate: 0.38,
    slowPlayRate: 0.62,
    leyTendency: 0.66,
    aggressionBias: 2,
    courageOnDefense: 0.35,
  },
  {
    id: 'el_carupanero',
    name: 'El Carupanero',
    archetype: 'Jugador de Falta',
    trucoBluffRate: 0.34,
    envidoBluffRate: 0.35,
    queryBluffRate: 0.24,
    slowPlayRate: 0.28,
    leyTendency: 0.38,
    aggressionBias: -7,
    courageOnDefense: 0.33,
  },
  {
    id: 'negro_primero',
    name: 'Negro Primero',
    archetype: 'Sin Miedo al Vale 9',
    trucoBluffRate: 0.38,
    envidoBluffRate: 0.26,
    queryBluffRate: 0.18,
    slowPlayRate: 0.22,
    leyTendency: 0.35,
    aggressionBias: -10,
    courageOnDefense: 0.46,
  },
  {
    id: 'la_sifrina',
    name: 'La Sifrina',
    archetype: 'Póquer de Cartas',
    trucoBluffRate: 0.32,
    envidoBluffRate: 0.28,
    queryBluffRate: 0.42,
    slowPlayRate: 0.50,
    leyTendency: 0.54,
    aggressionBias: -3,
    courageOnDefense: 0.29,
  },
  {
    id: 'el_guaro',
    name: 'El Guaro',
    archetype: 'Calculador Preciso',
    trucoBluffRate: 0.15,
    envidoBluffRate: 0.16,
    queryBluffRate: 0.16,
    slowPlayRate: 0.44,
    leyTendency: 0.52,
    aggressionBias: 1,
    courageOnDefense: 0.37,
  },
  {
    id: 'zuliano_fijo',
    name: 'Zuliano Fijo',
    archetype: 'Rey del Envido',
    trucoBluffRate: 0.24,
    envidoBluffRate: 0.36,
    queryBluffRate: 0.28,
    slowPlayRate: 0.35,
    leyTendency: 0.40,
    aggressionBias: -4,
    courageOnDefense: 0.31,
  },
  {
    id: 'la_orientala',
    name: 'La Orientala',
    archetype: 'Táctica de Primera',
    trucoBluffRate: 0.25,
    envidoBluffRate: 0.22,
    queryBluffRate: 0.27,
    slowPlayRate: 0.49,
    leyTendency: 0.58,
    aggressionBias: -1,
    courageOnDefense: 0.34,
  },
  {
    id: 'el_tuyero',
    name: 'El Tuyero',
    archetype: 'Farolero Nato',
    trucoBluffRate: 0.44,
    envidoBluffRate: 0.32,
    queryBluffRate: 0.40,
    slowPlayRate: 0.32,
    leyTendency: 0.46,
    aggressionBias: -6,
    courageOnDefense: 0.39,
  },
  {
    id: 'pana_cheo',
    name: 'Pana Cheo',
    archetype: 'Socio Leal',
    trucoBluffRate: 0.19,
    envidoBluffRate: 0.17,
    queryBluffRate: 0.12,
    slowPlayRate: 0.42,
    leyTendency: 0.48,
    aggressionBias: -2,
    courageOnDefense: 0.36,
  },
  {
    id: 'reina_oro',
    name: 'Reina del Oro',
    archetype: 'Matadora de Vira',
    trucoBluffRate: 0.30,
    envidoBluffRate: 0.25,
    queryBluffRate: 0.30,
    slowPlayRate: 0.55,
    leyTendency: 0.64,
    aggressionBias: -3,
    courageOnDefense: 0.41,
  },
];

export function getBotPersonality(personalityId?: string): BotPersonality {
  if (personalityId) {
    const found = BOT_PERSONALITIES.find((p) => p.id === personalityId);
    if (found) return found;
  }
  return BOT_PERSONALITIES[3]; // Balanced default fallback
}

export function pickUniqueBotPersonalities(
  count: number,
  excludeIds: string[] = []
): BotPersonality[] {
  const excluded = new Set(excludeIds);
  const pool = BOT_PERSONALITIES.filter((p) => !excluded.has(p.id));
  const source = pool.length >= count ? [...pool] : [...BOT_PERSONALITIES];
  for (let i = source.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [source[i], source[j]] = [source[j], source[i]];
  }
  return source.slice(0, count);
}
