export type VoicePackGender = 'male' | 'female';
export type VoicePackCategory = 'canto' | 'sena';

export interface VoicePackEntry {
  id: string;
  text: string;
  spokenText: string;
  aliases?: string[];
  category: VoicePackCategory;
  style: string;
}

export const VOICE_PACK_VERSION = 'v1';

/**
 * Curated catalog of Venezuelan Truco cantos and private 2v2 partner signals.
 * Both Male (Fenrir) and Female (Kore) voices are synthesized once server-side
 * and optionally downloaded by players over Wi-Fi for offline table playback.
 */
export const VOICE_PACK_ENTRIES: VoicePackEntry[] = [
  // --- Cantos oficiales ---
  {
    id: 'truco',
    text: '¡Truco!',
    spokenText: '¡Truco!',
    category: 'canto',
    style: 'Confident, playful Venezuelan card player calling Truco naturally in Spanish',
  },
  {
    id: 'retruco',
    text: '¡Retruco!',
    spokenText: '¡Retruco!',
    category: 'canto',
    style: 'Bold, energetic Venezuelan card player raising the bet with Retruco in Spanish',
  },
  {
    id: 'vale_nueve',
    text: '¡Vale Nueve!',
    spokenText: '¡Vale nueve!',
    category: 'canto',
    style: 'Decisive, expressive Venezuelan card player calling Vale nueve in Spanish',
  },
  {
    id: 'vale_juego',
    text: '¡Vale Juego!',
    spokenText: '¡Vale juego!',
    category: 'canto',
    style: 'Dramatic, confident Venezuelan card player calling Vale juego in Spanish',
  },
  {
    id: 'quiero',
    text: '¡Quiero!',
    spokenText: '¡Quiero!',
    category: 'canto',
    style: 'Firm, natural Venezuelan Spanish accepting a card game challenge',
  },
  {
    id: 'no_quiero',
    text: 'No quiero',
    spokenText: 'No quiero.',
    category: 'canto',
    style: 'Calm, conversational Venezuelan Spanish declining a bet at a card table',
  },
  {
    id: 'quiero_y_retruco',
    text: '¡Quiero y Retruco!',
    spokenText: '¡Quiero y retruco!',
    category: 'canto',
    style: 'Sharp, excited Venezuelan card player accepting and raising immediately',
  },
  {
    id: 'quiero_y_vale_nueve',
    text: '¡Quiero y Vale Nueve!',
    spokenText: '¡Quiero y vale nueve!',
    category: 'canto',
    style: 'Passionate, confident Venezuelan card player raising to nine points',
  },
  {
    id: 'quiero_y_la_falta',
    text: '¡Quiero y la Falta!',
    spokenText: '¡Quiero y la falta!',
    category: 'canto',
    style: 'High-stakes, thrilling Venezuelan card player going all-in',
  },
  {
    id: 'me_voy_al_mazo',
    text: 'Me voy al mazo',
    spokenText: 'Me voy al mazo.',
    category: 'canto',
    style: 'Relaxed, matter-of-fact Venezuelan card player folding their hand',
  },
  {
    id: 'tapada',
    text: 'Tapada',
    spokenText: 'Tapada.',
    category: 'canto',
    style: 'Mysterious, quiet Venezuelan card player placing a hidden card',
  },
  {
    id: 'tapada_y_truco',
    text: 'Tapada y ¡Truco!',
    spokenText: '¡Tapada y truco!',
    category: 'canto',
    style: 'Sly, confident Venezuelan card player calling Truco on a hidden card',
  },
  {
    id: 'envido',
    text: '¡Envido!',
    spokenText: '¡Envido!',
    category: 'canto',
    style: 'Lively, natural Venezuelan card player calling Envido in Spanish',
  },
  {
    id: 'real_envido',
    text: '¡Real Envido!',
    spokenText: '¡Real envido!',
    category: 'canto',
    style: 'Strong, assertive Venezuelan card player calling Real envido',
  },
  {
    id: 'falta_envido',
    text: '¡Falta Envido!',
    spokenText: '¡Falta envido!',
    category: 'canto',
    style: 'Bold, dramatic Venezuelan card player calling Falta envido',
  },
  {
    id: 'quiero_y_envido',
    text: '¡Quiero y Envido!',
    spokenText: '¡Quiero y envido!',
    category: 'canto',
    style: 'Quick, competitive Venezuelan card player accepting and raising Envido',
  },
  {
    id: 'envido_3',
    text: '¡Envido 3!',
    spokenText: '¡Envido tres!',
    category: 'canto',
    style: 'Crisp, natural Venezuelan card player calling Envido tres',
  },
  {
    id: 'envido_4',
    text: '¡Envido 4!',
    spokenText: '¡Envido cuatro!',
    category: 'canto',
    style: 'Crisp, natural Venezuelan card player calling Envido cuatro',
  },
  {
    id: 'envido_5',
    text: '¡Envido 5!',
    spokenText: '¡Envido cinco!',
    category: 'canto',
    style: 'Crisp, natural Venezuelan card player calling Envido cinco',
  },
  {
    id: 'envido_6',
    text: '¡Envido 6!',
    spokenText: '¡Envido seis!',
    category: 'canto',
    style: 'Crisp, natural Venezuelan card player calling Envido seis',
  },
  {
    id: 'define_mi_companero',
    text: 'Define mi compañero',
    spokenText: 'Define mi compañero.',
    category: 'canto',
    style: 'Calm, respectful Venezuelan card player passing the decision to their partner',
  },
  {
    id: 'flor',
    text: '¡Flor!',
    spokenText: '¡Flor!',
    category: 'canto',
    style: 'Cheerful, triumphant Venezuelan card player announcing Flor',
  },
  {
    id: 'flor_y_envido',
    text: '¡Flor y Envido!',
    spokenText: '¡Flor y envido!',
    category: 'canto',
    style: 'Excited, confident Venezuelan card player announcing Flor y envido',
  },
  {
    id: 'con_flor',
    text: '¡Con Flor!',
    spokenText: '¡Con flor!',
    category: 'canto',
    style: 'Proud, natural Venezuelan card player replying Con flor',
  },
  {
    id: 'con_flor_quiero',
    text: '¡Con Flor Quiero!',
    spokenText: '¡Con flor quiero!',
    category: 'canto',
    style: 'Firm, energetic Venezuelan card player accepting a Flor challenge',
  },
  {
    id: 'con_flor_quiero_y_envido',
    text: '¡Con Flor Quiero y Envido!',
    spokenText: '¡Con flor quiero y envido!',
    category: 'canto',
    style: 'Bold, triumphant Venezuelan card player raising Flor y envido',
  },
  {
    id: 'con_flor_quiero_y_al_resto',
    text: '¡Con Flor Quiero y al Resto!',
    spokenText: '¡Con flor quiero y al resto!',
    category: 'canto',
    style: 'Dramatic, fearless Venezuelan card player going al resto with Flor',
  },
  {
    id: 'no_quiero_chica',
    text: 'No quiero, la mía es chica',
    spokenText: 'No quiero, la mía es chica.',
    category: 'canto',
    style: 'Friendly, honest Venezuelan card player conceding a Flor bet',
  },
  {
    id: 'a_ley',
    text: '¡A Ley!',
    spokenText: '¡A ley!',
    category: 'canto',
    style: 'Clever, composed Venezuelan card player declaring A ley',
  },
  {
    id: 'mas_a_ley_juego',
    text: '¡Más a Ley juego!',
    spokenText: '¡Más a ley juego!',
    category: 'canto',
    style: 'Confident, playful Venezuelan card player replying Más a ley juego',
  },
  {
    id: 'mas_a_ley_y_envido',
    text: '¡Más a Ley juego y Envido!',
    spokenText: '¡Más a ley juego y envido!',
    category: 'canto',
    style: 'Bold, natural Venezuelan card player replying Más a ley juego y envido',
  },
  {
    id: 'mas_a_ley_y_al_resto',
    text: '¡Más a Ley juego y al Resto!',
    spokenText: '¡Más a ley juego y al resto!',
    category: 'canto',
    style: 'Thrilling, assertive Venezuelan card player challenging al resto',
  },
  {
    id: 'son_buenas',
    text: 'Son buenas',
    spokenText: 'Son buenas.',
    category: 'canto',
    style: 'Polite, casual Venezuelan card player conceding points',
  },
  {
    id: 'pido_flor',
    text: '¡Pido Flor!',
    spokenText: '¡Pido flor!',
    category: 'canto',
    style: 'Sharp, alert Venezuelan card player invoking Privo de Flor',
  },
  {
    id: 'no_hay_flor',
    text: 'No hay Flor',
    spokenText: 'No hay flor.',
    category: 'canto',
    style: 'Direct, calm Venezuelan card player confirming no Flor',
  },
  {
    id: 'privo_y_truco',
    text: '¡Privo y Truco!',
    spokenText: '¡Privo y truco!',
    category: 'canto',
    style: 'Decisive, thrilling Venezuelan card player countering with Privo y truco',
  },

  // --- Señas y consultas privadas entre compañeros ---
  {
    id: 'q_voy',
    text: '¿Voy?',
    spokenText: '¿Voy?',
    category: 'sena',
    style: 'Quiet, conspiratorial Venezuelan Spanish partner question at a card table',
  },
  {
    id: 'q_que_tienes',
    text: '¿Qué tienes?',
    spokenText: '¿Qué tienes?',
    category: 'sena',
    style: 'Low-voiced, curious Venezuelan Spanish partner question at a card table',
  },
  {
    id: 'q_que_tienes_pego_truco',
    text: '¿Qué tienes? ¿Pego Truco?',
    spokenText: '¿Qué tienes? ¿Pego truco?',
    category: 'sena',
    style: 'Quick, low-voiced Venezuelan Spanish partner check before calling Truco',
  },
  {
    id: 'q_envite',
    text: '¿Cómo estás de Envite?',
    spokenText: '¿Cómo estás de envite?',
    category: 'sena',
    style: 'Subtle, conspiratorial Venezuelan Spanish partner question about Envido points',
  },
  {
    id: 'q_vengo_fallback',
    text: 'No puedo con algo mayor, ¿juego la mayor o paso?',
    spokenText: 'No puedo con algo mayor, ¿juego la mayor o paso?',
    category: 'sena',
    style: 'Quiet, tactical Venezuelan Spanish partner question',
  },
  {
    id: 'd_voy',
    text: '¡Voy!',
    spokenText: '¡Voy!',
    aliases: ['Voy', '¡Voy! (Haz primera)'],
    category: 'sena',
    style: 'Clear, decisive Venezuelan Spanish signal telling your partner Voy',
  },
  {
    id: 'd_ven',
    text: '¡Ven!',
    spokenText: '¡Ven!',
    aliases: ['Ven'],
    category: 'sena',
    style: 'Short, crisp Venezuelan Spanish signal telling your partner Ven',
  },
  {
    id: 'd_juega_alto',
    text: 'Juega alto',
    spokenText: 'Juega alto.',
    category: 'sena',
    style: 'Low-voiced, firm Venezuelan Spanish instruction to play high',
  },
  {
    id: 'd_juega_bajo',
    text: 'Juega bajo',
    spokenText: 'Juega bajo.',
    category: 'sena',
    style: 'Low-voiced, calm Venezuelan Spanish instruction to play low',
  },
  {
    id: 'd_juega_pasando',
    text: 'Juega pasando',
    spokenText: 'Juega pasando.',
    aliases: ['Juega pasando (voltea)'],
    category: 'sena',
    style: 'Subtle, calm Venezuelan Spanish instruction to pass face-down',
  },
  {
    id: 'd_juega_la_mayor',
    text: 'Juega la mayor',
    spokenText: 'Juega la mayor.',
    category: 'sena',
    style: 'Crisp, tactical Venezuelan Spanish instruction to play the highest card',
  },
  {
    id: 'd_juega_la_menor',
    text: 'Juega la menor',
    spokenText: 'Juega la menor.',
    category: 'sena',
    style: 'Crisp, tactical Venezuelan Spanish instruction to play the lowest card',
  },
  {
    id: 'd_pega_truco',
    text: '¡Pega Truco!',
    spokenText: '¡Pega truco!',
    category: 'sena',
    style: 'Urgent, conspiratorial Venezuelan Spanish signal telling partner to call Truco',
  },
  {
    id: 'd_pega_truco_alto',
    text: '¡Pega Truco y juega alto!',
    spokenText: '¡Pega truco y juega alto!',
    category: 'sena',
    style: 'Sharp, excited Venezuelan Spanish partner signal to call Truco and play high',
  },
  {
    id: 'd_pega_truco_bajo',
    text: '¡Pega Truco y juega bajo!',
    spokenText: '¡Pega truco y juega bajo!',
    category: 'sena',
    style: 'Clever, tactical Venezuelan Spanish partner signal to call Truco and play low',
  },
  {
    id: 'd_pega_truco_pasa',
    text: '¡Pega Truco y pasa!',
    spokenText: '¡Pega truco y pasa!',
    category: 'sena',
    style: 'Sly, tactical Venezuelan Spanish partner signal to call Truco and pass',
  },
  {
    id: 'd_calma_no_truco',
    text: 'Calma, no cantes Truco',
    spokenText: 'Calma, no cantes truco.',
    aliases: ['Calma, aún no pegues Truco'],
    category: 'sena',
    style: 'Reassuring, low-voiced Venezuelan Spanish signal to hold back on Truco',
  },
  {
    id: 'd_calma_no_envido',
    text: 'Calma, no envídes',
    spokenText: 'Calma, no envides.',
    category: 'sena',
    style: 'Reassuring, low-voiced Venezuelan Spanish signal to skip Envido',
  },
  {
    id: 'r_vente_voy',
    text: '¡Vente / Voy!',
    spokenText: '¡Vente, voy!',
    category: 'sena',
    style: 'Confident, upbeat Venezuelan Spanish partner reply ready to back up',
  },
  {
    id: 'r_no_vengas',
    text: 'No vengas',
    spokenText: 'No vengas.',
    category: 'sena',
    style: 'Calm, cautious Venezuelan Spanish partner warning',
  },
  {
    id: 'r_no_vayas',
    text: 'No vayas',
    spokenText: 'No vayas.',
    category: 'sena',
    style: 'Calm, cautious Venezuelan Spanish partner reply declining challenge',
  },
  {
    id: 'r_tengo_algo',
    text: 'Tengo algo',
    spokenText: 'Tengo algo.',
    category: 'sena',
    style: 'Composed, subtly optimistic Venezuelan Spanish partner reply',
  },
  {
    id: 'r_tengo_poco',
    text: 'Tengo poco',
    spokenText: 'Tengo poco.',
    category: 'sena',
    style: 'Honest, modest Venezuelan Spanish partner reply',
  },
  {
    id: 'r_no_tengo_nada',
    text: 'No tengo nada',
    spokenText: 'No tengo nada.',
    category: 'sena',
    style: 'Quiet, candid Venezuelan Spanish partner reply admitting a weak hand',
  },
  {
    id: 'r_aumentale',
    text: '¡Auméntale!',
    spokenText: '¡Auméntale!',
    category: 'sena',
    style: 'Eager, encouraging Venezuelan Spanish partner signal to raise the bet',
  },
  {
    id: 'r_tengo_que_ir',
    text: 'Tengo que ir',
    spokenText: 'Tengo que ir.',
    category: 'sena',
    style: 'Resigned, natural Venezuelan Spanish partner comment playing forced card',
  },
];

// Conservative estimate (~44 KB per short 24kHz WAV clip across male + female voices)
export const ESTIMATED_BYTES_PER_CLIP = 44 * 1024;
export const ESTIMATED_TOTAL_PACK_BYTES =
  VOICE_PACK_ENTRIES.length * 2 * ESTIMATED_BYTES_PER_CLIP;

export function normalizeVoicePhraseKey(raw: string): string {
  let clean = raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[¡!¿?(),./]/g, ' ')
    .replace(/\bcomp\./gi, 'companero')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();

  if (/^envido\s*\d+/i.test(clean)) {
    clean = clean.replace(/^envido\s+/, 'envido ');
  }
  return clean;
}

const ENTRY_LOOKUP = new Map<string, VoicePackEntry>();
for (const entry of VOICE_PACK_ENTRIES) {
  ENTRY_LOOKUP.set(normalizeVoicePhraseKey(entry.text), entry);
  if (entry.aliases) {
    for (const alias of entry.aliases) {
      ENTRY_LOOKUP.set(normalizeVoicePhraseKey(alias), entry);
    }
  }
}

export function findVoicePackEntryForPhrase(rawPhrase: string): VoicePackEntry | null {
  const key = normalizeVoicePhraseKey(rawPhrase);
  if (!key) return null;
  return ENTRY_LOOKUP.get(key) ?? null;
}

export function findVoicePackEntryById(id: string): VoicePackEntry | null {
  return VOICE_PACK_ENTRIES.find((entry) => entry.id === id) ?? null;
}
