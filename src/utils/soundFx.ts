import {
  getCachedVoiceClipUrlForPhrase,
  initVoicePackCache,
  isVoicePackActive,
} from './voicePackClient';

export type VoiceGender = 'male' | 'female';
export type UserVoicePreference = 'auto' | VoiceGender;

const VOICE_PREF_KEY = 'trukings_voice_gender';

const MALE_EXCEPTIONS_ENDING_IN_A = new Set([
  'luca',
  'borja',
  'joshua',
  'josua',
  'nikola',
  'nicola',
  'mustafa',
  'elias',
  'garcia',
  'mendoza',
  'bautista',
  'evangelista',
]);

const FEMALE_SPECIAL_NAMES = new Set([
  'carmen',
  'beatriz',
  'raquel',
  'isabel',
  'mercedes',
  'marisol',
  'pilar',
  'luz',
  'sol',
  'rocio',
  'belen',
  'ines',
  'irene',
  'noemi',
  'abigail',
  'ruth',
  'ester',
  'esther',
  'edith',
  'judith',
  'ingrid',
  'astrid',
  'yulimar',
  'yuleidy',
  'genesis',
  'nayeli',
  'scarlett',
  'karen',
  'sharon',
  'jennifer',
  'stephanie',
  'nicole',
  'michelle',
  'chloe',
  'zoe',
  'liss',
  'marife',
  'maite',
]);

export function inferVoiceGenderFromName(name?: string): VoiceGender {
  const first = (name || '')
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .split(/[\s._-]+/)[0];
  if (!first) return 'male';
  if (FEMALE_SPECIAL_NAMES.has(first)) return 'female';
  if (MALE_EXCEPTIONS_ENDING_IN_A.has(first)) return 'male';
  if (first.endsWith('a') && first.length >= 3) return 'female';
  return 'male';
}

export function getUserVoicePreference(): UserVoicePreference {
  try {
    const val = localStorage.getItem(VOICE_PREF_KEY);
    if (val === 'male' || val === 'female' || val === 'auto') return val;
  } catch {
    // Ignore storage issues
  }
  return 'auto';
}

export function setUserVoicePreference(pref: UserVoicePreference) {
  try {
    localStorage.setItem(VOICE_PREF_KEY, pref);
  } catch {
    // Ignore storage issues
  }
}

export function resolveLocalUserVoiceGender(name?: string): VoiceGender {
  const pref = getUserVoicePreference();
  if (pref === 'male' || pref === 'female') return pref;
  return inferVoiceGenderFromName(name);
}

const ES_LANG_PRIORITY = ['es-ve', 'es-419', 'es-co', 'es-mx', 'es-us', 'es-ar', 'es-cl', 'es-pe', 'es-es', 'es'];

function scoreSpanishVoice(v: SpeechSynthesisVoice): number {
  const lang = v.lang.toLowerCase();
  const idx = ES_LANG_PRIORITY.findIndex((prefix) => lang === prefix || lang.startsWith(`${prefix}-`));
  const langScore = idx === -1 ? (lang.startsWith('es') ? 20 : 99) : idx;
  const localBonus = v.localService ? 0 : 0.2;
  return langScore + localBonus;
}

function classifyVoiceGender(v: SpeechSynthesisVoice): VoiceGender | 'unknown' {
  const name = v.name.toLowerCase();
  const uri = (v.voiceURI || '').toLowerCase();
  const combined = `${name} ${uri}`;

  // Check female markers first because "female" contains "male"
  if (
    /\b(female|woman|mujer|femenin|chica|girl)\b/.test(combined) ||
    /(sabina|helena|laura|monica|mónica|paulina|dalia|paloma|lucia|lucía|sofia|sofía|carmen|angelica|angélica|francisca|esperanza|elena|camila|marisol|valentina|ximena|renata|constanza|consuelo|isabela|salome|salomé|catalina|valeria|mariana|jimena|es-es-x-eea|es-es-x-eec|es-es-x-ana|es-us-x-sfb|es-us-x-sfe-female)/.test(
      combined
    )
  ) {
    return 'female';
  }

  if (
    /\b(male|man|hombre|masculin|chico|boy)\b/.test(combined) ||
    /(jorge|pablo|raul|raúl|juan|diego|carlos|alvaro|álvaro|enrique|mateo|andres|andrés|rodrigo|tomas|tomás|alonso|sebastian|sebastián|gerardo|emilio|luciano|miguel|antonio|gabriel|es-es-x-eed|es-es-x-eef|es-us-x-sfd|es-us-x-sfe)/.test(
      combined
    )
  ) {
    return 'male';
  }

  // Chrome & Android default Google español voices without explicit gender suffix are female
  if (combined.includes('google español') || combined.includes('google spanish')) {
    return 'female';
  }

  return 'unknown';
}

function deterministicJitter(seed?: string): number {
  if (!seed) return 0;
  let hash = 0;
  for (let i = 0; i < seed.length; i++) {
    hash = (hash * 31 + seed.charCodeAt(i)) | 0;
  }
  return ((Math.abs(hash) % 7) - 3) * 0.012; // -0.036 .. +0.036
}

class SoundEngine {
  private ctx: AudioContext | null = null;
  private cachedVoices: SpeechSynthesisVoice[] = [];
  private voicesListenerBound = false;
  private activeVoiceAudio: HTMLAudioElement | null = null;
  public muted = false;

  private ensureVoicesLoaded(): SpeechSynthesisVoice[] {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return [];
    if (!this.voicesListenerBound) {
      this.voicesListenerBound = true;
      try {
        window.speechSynthesis.addEventListener?.('voiceschanged', () => {
          this.cachedVoices = window.speechSynthesis.getVoices();
        });
      } catch {
        // Older WebViews may not support addEventListener on speechSynthesis
      }
    }
    const live = window.speechSynthesis.getVoices();
    if (live.length > 0) {
      this.cachedVoices = live;
    }
    return this.cachedVoices;
  }

  private pickVoiceAndPitch(
    gender: VoiceGender,
    speakerId?: string
  ): { voice: SpeechSynthesisVoice | null; pitch: number; rate: number } {
    const voices = this.ensureVoicesLoaded();
    const esVoices = voices
      .filter((v) => v.lang.toLowerCase().startsWith('es'))
      .sort((a, b) => scoreSpanishVoice(a) - scoreSpanishVoice(b));

    const jitter = deterministicJitter(speakerId);

    if (esVoices.length === 0) {
      return {
        voice: null,
        pitch: gender === 'male' ? 0.78 + jitter : 1.15 + jitter,
        rate: gender === 'male' ? 1.03 : 1.06,
      };
    }

    const matching = esVoices.filter((v) => classifyVoiceGender(v) === gender);
    if (matching.length > 0) {
      return {
        voice: matching[0],
        pitch: (gender === 'male' ? 0.95 : 1.05) + jitter,
        rate: gender === 'male' ? 1.03 : 1.06,
      };
    }

    // Device only exposes 1 Spanish voice (or non-matching gender): shape pitch clearly so gender is distinct
    const fallback = esVoices[0];
    const fallbackGender = classifyVoiceGender(fallback);
    if (gender === 'male') {
      const pitch = fallbackGender === 'female' ? 0.72 + jitter : 0.84 + jitter;
      return { voice: fallback, pitch, rate: 1.02 };
    }
    const pitch = fallbackGender === 'male' ? 1.24 + jitter : 1.16 + jitter;
    return { voice: fallback, pitch, rate: 1.07 };
  }

  private getCtx(): AudioContext | null {
    if (this.muted || typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        this.ctx = new AudioCtx();
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  /**
   * Call on user tap/click so mobile browsers allow AudioContext & speechSynthesis for subsequent bot cantos.
   */
  public unlock() {
    if (typeof window === 'undefined') return;
    if (isVoicePackActive()) {
      initVoicePackCache().catch(() => {});
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    if ('speechSynthesis' in window) {
      try {
        this.ensureVoicesLoaded();
        if (window.speechSynthesis.paused) {
          window.speechSynthesis.resume();
        }
      } catch {
        // Ignore
      }
    }
  }

  public playCardSnap() {
    const ctx = this.getCtx();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(190, now);
    osc.frequency.exponentialRampToValueAtTime(65, now + 0.06);
    gain.gain.setValueAtTime(0.16, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.07);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.075);
  }

  public playDeal() {
    const ctx = this.getCtx();
    if (!ctx) return;
    const now = ctx.currentTime;
    [0, 0.06, 0.12].forEach((offset, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(240 + idx * 45, now + offset);
      osc.frequency.exponentialRampToValueAtTime(110, now + offset + 0.05);
      gain.gain.setValueAtTime(0.09, now + offset);
      gain.gain.exponentialRampToValueAtTime(0.001, now + offset + 0.055);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + offset);
      osc.stop(now + offset + 0.06);
    });
  }

  public playCanto() {
    const ctx = this.getCtx();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(523.25, now);
    osc.frequency.setValueAtTime(659.25, now + 0.08);
    gain.gain.setValueAtTime(0.12, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.25);
  }

  public playVictory() {
    const ctx = this.getCtx();
    if (!ctx) return;
    const now = ctx.currentTime;
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, now + idx * 0.09);
      gain.gain.setValueAtTime(0.11, now + idx * 0.09);
      gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.09 + 0.35);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + idx * 0.09);
      osc.stop(now + idx * 0.09 + 0.36);
    });
  }

  public stopSpeech() {
    if (typeof window === 'undefined') return;
    if (this.activeVoiceAudio) {
      try {
        this.activeVoiceAudio.pause();
        this.activeVoiceAudio.currentTime = 0;
      } catch {
        // Ignore audio stop error
      }
      this.activeVoiceAudio = null;
    }
    try {
      window.TruKingsNative?.stopSpeech?.();
    } catch {
      // Ignore native bridge error
    }
    if ('speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // Ignore
      }
    }
  }

  private speakWithDeviceTts(
    rawPhrase: string,
    gender: VoiceGender,
    speakerId?: string
  ) {
    let phrase = rawPhrase
      .replace(/[¡!¿?()]/g, ' ')
      .replace(/\bcomp\./gi, 'compañero')
      .replace(/\s+/g, ' ')
      .trim();

    if (/^envido\s*\d+/i.test(phrase)) {
      phrase = phrase.replace(/^envido\s+/i, 'Envido ');
    }
    if (!phrase) return;

    const jitter = deterministicJitter(speakerId);
    const nativePitch = Math.max(0.55, Math.min(1.65, (gender === 'male' ? 0.85 : 1.14) + jitter));
    const nativeRate = gender === 'male' ? 1.03 : 1.06;

    // Prefer native Android TTS inside the APK WebView (where window.speechSynthesis is often silent/unsupported)
    try {
      if (window.TruKingsNative?.speakCanto?.(phrase, gender, nativePitch, nativeRate)) {
        return;
      }
    } catch {
      // Fall through to Web Speech API
    }

    if (!('speechSynthesis' in window)) return;

    if (window.speechSynthesis.paused) {
      window.speechSynthesis.resume();
    }
    // Only cancel if multiple utterances are already queued to avoid cutting off back-to-back cantos
    if (window.speechSynthesis.pending) {
      window.speechSynthesis.cancel();
    }

    const { voice, pitch, rate } = this.pickVoiceAndPitch(gender, speakerId);

    const utterance = new SpeechSynthesisUtterance(phrase);
    utterance.lang = voice?.lang || 'es-VE';
    utterance.rate = rate;
    utterance.pitch = Math.max(0.55, Math.min(1.65, pitch));
    utterance.volume = 1.0;
    if (voice) {
      utterance.voice = voice;
    }

    window.speechSynthesis.speak(utterance);
  }

  /**
   * Speaks Truco cantos and partner signals.
   * Uses the offline downloaded humanized voice pack when installed & enabled,
   * and falls back seamlessly to native Android TTS or Web Speech API.
   */
  public speakCanto(rawPhrase: string, options?: { gender?: VoiceGender; speakerId?: string }) {
    if (this.muted || typeof window === 'undefined') return;
    try {
      const gender = options?.gender ?? 'male';

      if (isVoicePackActive()) {
        const cachedUrl = getCachedVoiceClipUrlForPhrase(rawPhrase, gender);
        if (cachedUrl) {
          if (this.activeVoiceAudio) {
            try {
              this.activeVoiceAudio.pause();
              this.activeVoiceAudio.currentTime = 0;
            } catch {
              // Ignore cleanup
            }
          }
          const audio = new Audio(cachedUrl);
          const jitter = deterministicJitter(options?.speakerId);
          audio.playbackRate = Math.max(0.92, Math.min(1.08, 1 + jitter * 0.6));
          audio.volume = 1.0;
          this.activeVoiceAudio = audio;
          audio.onended = () => {
            if (this.activeVoiceAudio === audio) {
              this.activeVoiceAudio = null;
            }
          };
          audio.play().catch(() => {
            if (this.activeVoiceAudio === audio) {
              this.activeVoiceAudio = null;
            }
            this.speakWithDeviceTts(rawPhrase, gender, options?.speakerId);
          });
          return;
        }
      }

      this.speakWithDeviceTts(rawPhrase, gender, options?.speakerId);
    } catch {
      // Speech synthesis error swallowed safely
    }
  }
}

export const soundFx = new SoundEngine();

