import {
  ESTIMATED_TOTAL_PACK_BYTES,
  VOICE_PACK_ENTRIES,
  VOICE_PACK_VERSION,
  findVoicePackEntryForPhrase,
  type VoicePackGender,
} from '../shared/voicePackCatalog';
import { BASE_PATH, getApiUrl, isLocalApkEnvironment } from './apiClient';

export type NetworkWifiStatus = 'wifi' | 'cellular' | 'offline' | 'unknown';

export interface VoicePackStatus {
  version: string;
  bundledInApk: boolean;
  installed: boolean;
  enabled: boolean;
  clipCount: number;
  totalClips: number;
  totalBytes: number;
  estimatedTotalBytes: number;
  downloading: boolean;
  progressDone: number;
  progressTotal: number;
  lastError: string | null;
}

interface StoredClipRecord {
  key: string;
  blob: Blob;
  bytes: number;
}

interface VoicePackMeta {
  version: string;
  installed: boolean;
  enabled: boolean;
  clipCount: number;
  totalBytes: number;
}

const DB_NAME = 'trukings_voice_pack_db';
const DB_VERSION = 1;
const STORE_NAME = 'clips';
const META_STORAGE_KEY = 'trukings_voice_pack_meta_v1';
const APK_ENABLED_KEY = 'trukings_voice_pack_apk_enabled';

const TOTAL_CLIPS = VOICE_PACK_ENTRIES.length * 2;

const memoryClipUrls = new Map<string, string>();
const listeners = new Set<() => void>();

let currentDownloadAbort: AbortController | null = null;
let hydratingPromise: Promise<void> | null = null;
let hydratedOnce = false;

let runtimeStatus: VoicePackStatus = loadInitialStatus();

function makeClipKey(gender: VoicePackGender, entryId: string): string {
  return `${VOICE_PACK_VERSION}:${gender}:${entryId}`;
}

function getStaticBundledClipUrl(gender: VoicePackGender, entryId: string): string {
  const safeGender = gender === 'female' ? 'female' : 'male';
  const safeId = entryId.replace(/[^a-z0-9_]/gi, '_');
  return `${BASE_PATH}/voice-pack/${VOICE_PACK_VERSION}/${safeGender}/${safeId}.wav`;
}

function loadApkEnabledPref(): boolean {
  if (typeof window === 'undefined') return true;
  try {
    const raw = localStorage.getItem(APK_ENABLED_KEY);
    return raw === null ? true : raw === '1';
  } catch {
    return true;
  }
}

function loadInitialStatus(): VoicePackStatus {
  const inApk = typeof window !== 'undefined' && isLocalApkEnvironment();
  if (inApk) {
    return {
      version: VOICE_PACK_VERSION,
      bundledInApk: true,
      installed: true,
      enabled: loadApkEnabledPref(),
      clipCount: TOTAL_CLIPS,
      totalClips: TOTAL_CLIPS,
      totalBytes: ESTIMATED_TOTAL_PACK_BYTES,
      estimatedTotalBytes: ESTIMATED_TOTAL_PACK_BYTES,
      downloading: false,
      progressDone: TOTAL_CLIPS,
      progressTotal: TOTAL_CLIPS,
      lastError: null,
    };
  }
  const base: VoicePackStatus = {
    version: VOICE_PACK_VERSION,
    bundledInApk: false,
    installed: false,
    enabled: false,
    clipCount: 0,
    totalClips: TOTAL_CLIPS,
    totalBytes: 0,
    estimatedTotalBytes: ESTIMATED_TOTAL_PACK_BYTES,
    downloading: false,
    progressDone: 0,
    progressTotal: TOTAL_CLIPS,
    lastError: null,
  };
  if (typeof window === 'undefined') return base;
  try {
    const raw = localStorage.getItem(META_STORAGE_KEY);
    if (!raw) return base;
    const parsed = JSON.parse(raw) as Partial<VoicePackMeta>;
    if (parsed.version !== VOICE_PACK_VERSION) return base;
    return {
      ...base,
      installed: Boolean(parsed.installed && (parsed.clipCount || 0) >= TOTAL_CLIPS),
      enabled: Boolean(parsed.enabled),
      clipCount: typeof parsed.clipCount === 'number' ? parsed.clipCount : 0,
      totalBytes: typeof parsed.totalBytes === 'number' ? parsed.totalBytes : 0,
    };
  } catch {
    return base;
  }
}

function persistMeta(status: VoicePackStatus) {
  if (typeof window === 'undefined') return;
  try {
    if (status.bundledInApk) {
      localStorage.setItem(APK_ENABLED_KEY, status.enabled ? '1' : '0');
      return;
    }
    const meta: VoicePackMeta = {
      version: status.version,
      installed: status.installed,
      enabled: status.enabled,
      clipCount: status.clipCount,
      totalBytes: status.totalBytes,
    };
    localStorage.setItem(META_STORAGE_KEY, JSON.stringify(meta));
  } catch {
    // Ignore storage quota errors cleanly
  }
}

function notify() {
  for (const fn of listeners) {
    try {
      fn();
    } catch {
      // Ignore subscriber error
    }
  }
}

function updateStatus(patch: Partial<VoicePackStatus>) {
  runtimeStatus = { ...runtimeStatus, ...patch };
  persistMeta(runtimeStatus);
  notify();
}

export function getVoicePackStatus(): VoicePackStatus {
  return runtimeStatus;
}

export function subscribeVoicePackStatus(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function isVoicePackActive(): boolean {
  return runtimeStatus.installed && runtimeStatus.enabled;
}

export function getNetworkWifiStatus(): NetworkWifiStatus {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') return 'unknown';
  if (navigator.onLine === false) return 'offline';

  try {
    if (typeof window.TruKingsNative?.isWifiConnected === 'function') {
      return window.TruKingsNative.isWifiConnected() ? 'wifi' : 'cellular';
    }
    const nativeType = window.TruKingsNative?.getNetworkType?.()?.toLowerCase();
    if (nativeType) {
      if (nativeType === 'wifi' || nativeType === 'ethernet') return 'wifi';
      if (nativeType === 'cellular' || nativeType === 'mobile') return 'cellular';
      if (nativeType === 'none' || nativeType === 'offline') return 'offline';
    }
  } catch {
    // Ignore native bridge unavailable
  }

  const navWithConn = navigator as Navigator & {
    connection?: { type?: string; saveData?: boolean };
    mozConnection?: { type?: string; saveData?: boolean };
    webkitConnection?: { type?: string; saveData?: boolean };
  };
  const conn = navWithConn.connection || navWithConn.mozConnection || navWithConn.webkitConnection;
  if (conn) {
    if (conn.saveData) return 'cellular';
    const rawType = (conn.type || '').toLowerCase();
    if (rawType === 'wifi' || rawType === 'ethernet') return 'wifi';
    if (rawType === 'cellular' || rawType === 'wimax') return 'cellular';
    if (rawType === 'none') return 'offline';
  }

  return 'unknown';
}

export function formatMegabytes(bytes: number): string {
  const mb = Math.max(0.1, bytes / (1024 * 1024));
  return `${mb.toFixed(1)} MB`;
}

function openClipsDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof window === 'undefined' || !('indexedDB' in window)) {
      reject(new Error('IndexedDB no disponible en este navegador'));
      return;
    }
    const req = window.indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'key' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('Error abriendo caché de voces'));
  });
}

async function getAllStoredClips(): Promise<StoredClipRecord[]> {
  const db = await openClipsDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readonly');
    const store = tx.objectStore(STORE_NAME);
    const req = store.getAll();
    req.onsuccess = () => resolve((req.result || []) as StoredClipRecord[]);
    req.onerror = () => reject(req.error || new Error('Error leyendo caché de voces'));
    tx.oncomplete = () => db.close();
  });
}

async function putStoredClip(record: StoredClipRecord): Promise<void> {
  const db = await openClipsDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    const store = tx.objectStore(STORE_NAME);
    store.put(record);
    tx.oncomplete = () => {
      db.close();
      resolve();
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error || new Error('Error guardando clip de voz'));
    };
  });
}

async function clearStoredClips(): Promise<void> {
  const db = await openClipsDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    const store = tx.objectStore(STORE_NAME);
    store.clear();
    tx.oncomplete = () => {
      db.close();
      resolve();
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error || new Error('Error borrando paquete de voces'));
    };
  });
}

function revokeMemoryUrls() {
  for (const url of memoryClipUrls.values()) {
    try {
      URL.revokeObjectURL(url);
    } catch {
      // Ignore revoke error
    }
  }
  memoryClipUrls.clear();
}

export async function initVoicePackCache(): Promise<void> {
  if (typeof window === 'undefined' || hydratedOnce) return;
  if (runtimeStatus.bundledInApk) {
    hydratedOnce = true;
    return;
  }
  if (hydratingPromise) return hydratingPromise;

  hydratingPromise = (async () => {
    try {
      const records = await getAllStoredClips();
      const prefix = `${VOICE_PACK_VERSION}:`;
      let clipCount = 0;
      let totalBytes = 0;
      for (const rec of records) {
        if (!rec?.key?.startsWith(prefix) || !(rec.blob instanceof Blob)) continue;
        clipCount++;
        totalBytes += rec.bytes || rec.blob.size;
        if (!memoryClipUrls.has(rec.key)) {
          memoryClipUrls.set(rec.key, URL.createObjectURL(rec.blob));
        }
      }
      const installed = clipCount >= TOTAL_CLIPS;
      updateStatus({
        installed,
        clipCount,
        totalBytes,
        enabled: installed ? runtimeStatus.enabled : false,
      });
      hydratedOnce = true;
    } catch {
      // IndexedDB unavailable or empty — fall back smoothly to device TTS
    } finally {
      hydratingPromise = null;
    }
  })();

  return hydratingPromise;
}

export function getCachedVoiceClipUrlForPhrase(
  rawPhrase: string,
  gender: VoicePackGender
): string | null {
  if (!isVoicePackActive()) return null;
  const entry = findVoicePackEntryForPhrase(rawPhrase);
  if (!entry) return null;
  if (runtimeStatus.bundledInApk) {
    return getStaticBundledClipUrl(gender, entry.id);
  }
  const key = makeClipKey(gender, entry.id);
  return memoryClipUrls.get(key) ?? null;
}

export function setVoicePackEnabled(enabled: boolean) {
  if (!runtimeStatus.installed && !runtimeStatus.bundledInApk) return;
  updateStatus({ enabled, lastError: null });
}

export function cancelVoicePackDownload() {
  if (currentDownloadAbort) {
    currentDownloadAbort.abort();
    currentDownloadAbort = null;
  }
}

export async function uninstallVoicePack(): Promise<void> {
  if (runtimeStatus.bundledInApk) return;
  cancelVoicePackDownload();
  revokeMemoryUrls();
  try {
    await clearStoredClips();
  } catch {
    // Ignore store cleanup issue
  }
  hydratedOnce = false;
  updateStatus({
    installed: false,
    enabled: false,
    clipCount: 0,
    totalBytes: 0,
    downloading: false,
    progressDone: 0,
    progressTotal: TOTAL_CLIPS,
    lastError: null,
  });
}

export async function fetchRemoteVoiceManifest(): Promise<{
  available: boolean;
  estimatedTotalBytes: number;
  totalClips: number;
} | null> {
  if (runtimeStatus.bundledInApk) {
    return {
      available: true,
      estimatedTotalBytes: ESTIMATED_TOTAL_PACK_BYTES,
      totalClips: TOTAL_CLIPS,
    };
  }
  try {
    const res = await fetch(getApiUrl(`${BASE_PATH}/api/voice-pack/manifest`), {
      method: 'GET',
      credentials: 'include',
    });
    if (!res.ok) return null;
    const data = (await res.json()) as {
      available?: boolean;
      estimatedTotalBytes?: number;
      totalClips?: number;
    };
    const est =
      typeof data.estimatedTotalBytes === 'number' && data.estimatedTotalBytes > 0
        ? data.estimatedTotalBytes
        : ESTIMATED_TOTAL_PACK_BYTES;
    updateStatus({
      estimatedTotalBytes: est,
      totalClips: typeof data.totalClips === 'number' ? data.totalClips : TOTAL_CLIPS,
    });
    return {
      available: Boolean(data.available),
      estimatedTotalBytes: est,
      totalClips: typeof data.totalClips === 'number' ? data.totalClips : TOTAL_CLIPS,
    };
  } catch {
    return null;
  }
}

export async function downloadVoicePack(options?: {
  allowUnknownWithConfirm?: boolean;
}): Promise<boolean> {
  if (runtimeStatus.bundledInApk) return true;
  if (runtimeStatus.downloading) return false;

  const net = getNetworkWifiStatus();
  if (net === 'offline') {
    updateStatus({ lastError: 'Sin conexión a internet. Conéctate a Wi-Fi para descargar.' });
    return false;
  }
  if (net === 'cellular') {
    updateStatus({
      lastError: 'Conectado por datos móviles. La descarga está restringida solo a Wi-Fi.',
    });
    return false;
  }
  if (net === 'unknown' && !options?.allowUnknownWithConfirm) {
    updateStatus({
      lastError: 'Confirma que estás conectado a una red Wi-Fi antes de descargar.',
    });
    return false;
  }

  await initVoicePackCache();

  const abortController = new AbortController();
  currentDownloadAbort = abortController;

  const tasks: Array<{ gender: VoicePackGender; entryId: string; key: string }> = [];
  const genders: VoicePackGender[] = ['male', 'female'];
  for (const gender of genders) {
    for (const entry of VOICE_PACK_ENTRIES) {
      tasks.push({
        gender,
        entryId: entry.id,
        key: makeClipKey(gender, entry.id),
      });
    }
  }

  const existingRecords = await getAllStoredClips().catch(() => [] as StoredClipRecord[]);
  const existingMap = new Map<string, number>();
  for (const r of existingRecords) {
    if (r?.key && r.blob instanceof Blob) {
      existingMap.set(r.key, r.bytes || r.blob.size);
      if (!memoryClipUrls.has(r.key)) {
        memoryClipUrls.set(r.key, URL.createObjectURL(r.blob));
      }
    }
  }

  const pendingTasks = tasks.filter((t) => !existingMap.has(t.key));
  let doneCount = tasks.length - pendingTasks.length;
  let accumulatedBytes = 0;
  for (const t of tasks) {
    accumulatedBytes += existingMap.get(t.key) || 0;
  }

  updateStatus({
    downloading: true,
    progressDone: doneCount,
    progressTotal: tasks.length,
    lastError: null,
  });

  let cursor = 0;
  let fatalError: string | null = null;
  const CONCURRENCY = 4;

  const worker = async () => {
    while (cursor < pendingTasks.length) {
      if (abortController.signal.aborted || fatalError) return;

      // Re-verify Wi-Fi guard during download so switching to cellular stops immediately
      const liveNet = getNetworkWifiStatus();
      if (liveNet === 'cellular' || liveNet === 'offline') {
        fatalError = 'Se perdió la conexión Wi-Fi — descarga pausada para proteger tus datos.';
        abortController.abort();
        return;
      }

      const task = pendingTasks[cursor++];
      if (!task) return;

      try {
        let blob: Blob | null = null;
        // Try static bundled asset first (fast CDN/local serve without touching API)
        const staticRes = await fetch(getStaticBundledClipUrl(task.gender, task.entryId), {
          method: 'GET',
          signal: abortController.signal,
        });
        const staticType = (staticRes.headers.get('content-type') || '').toLowerCase();
        if (staticRes.ok && (staticType.includes('audio') || staticType.includes('octet-stream'))) {
          const candidate = await staticRes.blob();
          if (candidate.size > 44) blob = candidate;
        }

        // Fall back to API endpoint if static clip is absent
        if (!blob) {
          const res = await fetch(
            getApiUrl(`${BASE_PATH}/api/voice-pack/clip/${task.gender}/${task.entryId}`),
            {
              method: 'GET',
              credentials: 'include',
              signal: abortController.signal,
            }
          );
          if (!res.ok) {
            let errMsg = `Error ${res.status} al descargar audio`;
            try {
              const payload = (await res.json()) as { error?: string };
              if (payload?.error) errMsg = payload.error;
            } catch {
              // Non-JSON error body
            }
            fatalError = errMsg;
            abortController.abort();
            return;
          }
          blob = await res.blob();
        }

        if (!blob || blob.size <= 44) {
          fatalError = 'Clip de audio recibido incompleto.';
          abortController.abort();
          return;
        }
        await putStoredClip({
          key: task.key,
          blob,
          bytes: blob.size,
        });
        const oldUrl = memoryClipUrls.get(task.key);
        if (oldUrl) {
          try {
            URL.revokeObjectURL(oldUrl);
          } catch {
            // Ignore revoke error
          }
        }
        memoryClipUrls.set(task.key, URL.createObjectURL(blob));
        doneCount++;
        accumulatedBytes += blob.size;
        updateStatus({
          progressDone: doneCount,
          clipCount: doneCount,
          totalBytes: accumulatedBytes,
        });
      } catch (err) {
        if ((err as { name?: string })?.name === 'AbortError') {
          return;
        }
        fatalError = 'Error de red durante la descarga del paquete de voces.';
        abortController.abort();
        return;
      }
    }
  };

  await Promise.all(Array.from({ length: CONCURRENCY }, () => worker()));

  const wasAborted = abortController.signal.aborted;
  if (currentDownloadAbort === abortController) {
    currentDownloadAbort = null;
  }

  if (fatalError) {
    updateStatus({
      downloading: false,
      lastError: fatalError,
    });
    return false;
  }

  if (wasAborted) {
    updateStatus({
      downloading: false,
      lastError: 'Descarga pausada por el usuario.',
    });
    return false;
  }

  const fullyInstalled = doneCount >= tasks.length;
  updateStatus({
    downloading: false,
    installed: fullyInstalled,
    enabled: fullyInstalled,
    clipCount: doneCount,
    totalBytes: accumulatedBytes,
    progressDone: doneCount,
    lastError: null,
  });
  return fullyInstalled;
}
