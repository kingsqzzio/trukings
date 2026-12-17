import { GoogleGenAI } from '@google/genai';
import fs from 'fs';
import path from 'path';
import {
  ESTIMATED_TOTAL_PACK_BYTES,
  VOICE_PACK_ENTRIES,
  VOICE_PACK_VERSION,
  findVoicePackEntryById,
  type VoicePackGender,
} from '../shared/voicePackCatalog.ts';

const GEMINI_KEY = (process.env.GEMINI_API_KEY || '').trim();

// Audio TTS requires v1beta and User-Agent header per SDK guidelines
const audioAi = GEMINI_KEY
  ? new GoogleGenAI({
      apiKey: GEMINI_KEY,
      apiVersion: 'v1beta',
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    })
  : null;

const CACHE_ROOT = path.join(process.cwd(), '.trukings_voice_cache', VOICE_PACK_VERSION);
const inFlightRequests = new Map<string, Promise<Buffer>>();

function ensureDirSync(dir: string) {
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
}

function getClipCachePath(gender: VoicePackGender, entryId: string): string {
  const safeGender = gender === 'female' ? 'female' : 'male';
  const safeId = entryId.replace(/[^a-z0-9_]/gi, '_');
  return path.join(CACHE_ROOT, safeGender, `${safeId}.wav`);
}

export function isVoicePackServiceAvailable(): boolean {
  if (audioAi) return true;
  // Also allow serving pre-warmed cached clips if already generated on disk
  try {
    const sample = getClipCachePath('male', VOICE_PACK_ENTRIES[0].id);
    return fs.existsSync(sample);
  } catch {
    return false;
  }
}

export function getVoicePackManifest() {
  let cachedClips = 0;
  let cachedBytes = 0;
  const genders: VoicePackGender[] = ['male', 'female'];
  for (const gender of genders) {
    for (const entry of VOICE_PACK_ENTRIES) {
      const p = getClipCachePath(gender, entry.id);
      try {
        if (fs.existsSync(p)) {
          const stat = fs.statSync(p);
          if (stat.size > 44) {
            cachedClips++;
            cachedBytes += stat.size;
          }
        }
      } catch {
        // Ignore single file stat error
      }
    }
  }

  const totalClips = VOICE_PACK_ENTRIES.length * 2;
  const estimatedTotalBytes =
    cachedClips > 0
      ? Math.round((cachedBytes / cachedClips) * totalClips)
      : ESTIMATED_TOTAL_PACK_BYTES;

  return {
    version: VOICE_PACK_VERSION,
    available: isVoicePackServiceAvailable(),
    totalClips,
    cachedClips,
    estimatedTotalBytes,
    entries: VOICE_PACK_ENTRIES.map((e) => ({
      id: e.id,
      text: e.text,
      category: e.category,
    })),
  };
}

export async function getOrGenerateVoiceClip(
  gender: VoicePackGender,
  entryId: string
): Promise<Buffer> {
  const entry = findVoicePackEntryById(entryId);
  if (!entry) {
    throw new Error(`Clip de voz no encontrado: ${entryId}`);
  }

  const cachePath = getClipCachePath(gender, entry.id);
  try {
    if (fs.existsSync(cachePath)) {
      const existing = await fs.promises.readFile(cachePath);
      if (existing.length > 44) {
        return existing;
      }
    }
  } catch {
    // Proceed to synthesize if unreadable
  }

  const lockKey = `${gender}:${entry.id}`;
  const pending = inFlightRequests.get(lockKey);
  if (pending) {
    return pending;
  }

  const task = (async (): Promise<Buffer> => {
    if (!audioAi) {
      throw new Error('Servicio de voces humanizadas no configurado en el servidor.');
    }

    const voice = gender === 'female' ? 'Kore' : 'Fenrir';
    const interaction = await audioAi.interactions.create({
      model: 'gemini-3.8-flash-lite-tts',
      input: [
        {
          type: 'text',
          text: entry.spokenText,
          annotations: [
            {
              type: 'speech_metadata',
              style: `${entry.style}. Natural Venezuelan Spanish pronunciation, no English accent, crisp short card-table delivery.`,
            },
          ],
        },
      ],
      response_format: { type: 'audio' },
      generation_config: {
        speech_config: [
          {
            language: 'es-US',
            voice,
          },
        ],
      },
      store: false,
    });

    const audio = interaction.output_audio;
    if (!audio?.data) {
      throw new Error(`La síntesis de voz no devolvió audio para ${entry.id}.`);
    }

    const wavBuffer = Buffer.from(audio.data, 'base64');
    if (wavBuffer.length <= 44) {
      throw new Error(`Audio inválido generado para ${entry.id}.`);
    }

    ensureDirSync(path.dirname(cachePath));
    const tmpPath = `${cachePath}.${process.pid}.${Date.now()}.tmp`;
    await fs.promises.writeFile(tmpPath, wavBuffer);
    await fs.promises.rename(tmpPath, cachePath);

    return wavBuffer;
  })();

  inFlightRequests.set(lockKey, task);
  try {
    return await task;
  } finally {
    inFlightRequests.delete(lockKey);
  }
}
