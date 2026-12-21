import React, { useEffect, useState } from 'react';
import {
  Check,
  Download,
  Loader2,
  Trash2,
  Volume2,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import {
  inferVoiceGenderFromName,
  resolveLocalUserVoiceGender,
  soundFx,
} from '../utils/soundFx';
import {
  cancelVoicePackDownload,
  downloadVoicePack,
  fetchRemoteVoiceManifest,
  formatMegabytes,
  getNetworkWifiStatus,
  getVoicePackStatus,
  initVoicePackCache,
  setVoicePackEnabled,
  subscribeVoicePackStatus,
  uninstallVoicePack,
  type NetworkWifiStatus,
  type VoicePackStatus,
} from '../utils/voicePackClient';

interface VoicePackCardProps {
  playerName?: string;
  compact?: boolean;
}

export const VoicePackCard: React.FC<VoicePackCardProps> = ({
  playerName = 'Jugador',
  compact = false,
}) => {
  const [status, setStatus] = useState<VoicePackStatus>(() => getVoicePackStatus());
  const [netStatus, setNetStatus] = useState<NetworkWifiStatus>(() => getNetworkWifiStatus());
  const [wifiConfirmed, setWifiConfirmed] = useState(false);

  useEffect(() => {
    const unsub = subscribeVoicePackStatus(() => {
      setStatus({ ...getVoicePackStatus() });
    });
    initVoicePackCache().catch(() => {});
    fetchRemoteVoiceManifest().catch(() => {});

    const refreshNet = () => setNetStatus(getNetworkWifiStatus());
    window.addEventListener('online', refreshNet);
    window.addEventListener('offline', refreshNet);

    const navWithConn = navigator as Navigator & {
      connection?: EventTarget;
      mozConnection?: EventTarget;
      webkitConnection?: EventTarget;
    };
    const conn =
      navWithConn.connection || navWithConn.mozConnection || navWithConn.webkitConnection;
    conn?.addEventListener?.('change', refreshNet);

    return () => {
      unsub();
      window.removeEventListener('online', refreshNet);
      window.removeEventListener('offline', refreshNet);
      conn?.removeEventListener?.('change', refreshNet);
    };
  }, []);

  const progressPct =
    status.progressTotal > 0
      ? Math.min(100, Math.round((status.progressDone / status.progressTotal) * 100))
      : 0;

  const isCellularBlocked = netStatus === 'cellular' || netStatus === 'offline';
  const needsUnknownConfirm = netStatus === 'unknown';
  const canStartDownload =
    !status.downloading &&
    !isCellularBlocked &&
    (!needsUnknownConfirm || wifiConfirmed);

  const handleTestVoice = () => {
    soundFx.unlock();
    const resolvedGender =
      resolveLocalUserVoiceGender(playerName) || inferVoiceGenderFromName(playerName);
    soundFx.speakCanto('¡Truco!', {
      gender: resolvedGender,
      speakerId: 'voice_pack_preview',
    });
  };

  return (
    <div
      className={`rounded-xl border border-white/15 bg-[#0A1E14] text-[#F7F4EC] ${
        compact ? 'p-3 space-y-2' : 'p-4 space-y-2.5'
      }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <Volume2 className="h-4 w-4 text-[#F5C542] shrink-0" />
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 flex-wrap">
              <span className="text-xs font-bold text-[#F7F4EC]">
                Paquete de Voces Humanizadas
              </span>
              <span className="rounded bg-white/10 px-1.5 py-0.5 text-[10px] font-medium text-[#BAC8C0]">
                {status.bundledInApk ? 'Incluido en APK' : 'Opcional'}
              </span>
            </div>
            <p className="text-[11px] text-[#9FB2A7] leading-snug">
              Cantos y señas (Hombre y Mujer) ·{' '}
              <span className="font-mono-tabular">
                ~{formatMegabytes(status.installed ? status.totalBytes : status.estimatedTotalBytes)}
              </span>{' '}
              · {status.bundledInApk ? 'Offline listo en app' : 'Uso offline'}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5 text-[10px] font-semibold shrink-0">
          {status.bundledInApk ? (
            <span className="inline-flex items-center gap-1 rounded bg-emerald-500/15 px-2 py-0.5 text-emerald-300 border border-emerald-500/30">
              <Check className="h-3 w-3" />
              Incluido
            </span>
          ) : (
            <>
              {netStatus === 'wifi' && (
                <span className="inline-flex items-center gap-1 rounded bg-emerald-500/15 px-2 py-0.5 text-emerald-300 border border-emerald-500/30">
                  <Wifi className="h-3 w-3" />
                  Wi-Fi listo
                </span>
              )}
              {netStatus === 'cellular' && (
                <span className="inline-flex items-center gap-1 rounded bg-amber-500/15 px-2 py-0.5 text-amber-300 border border-amber-500/30">
                  <WifiOff className="h-3 w-3" />
                  Datos móviles
                </span>
              )}
              {netStatus === 'offline' && (
                <span className="inline-flex items-center gap-1 rounded bg-rose-500/15 px-2 py-0.5 text-rose-300 border border-rose-500/30">
                  <WifiOff className="h-3 w-3" />
                  Sin red
                </span>
              )}
              {netStatus === 'unknown' && (
                <span className="inline-flex items-center gap-1 rounded bg-[#143525] px-2 py-0.5 text-[#C8D4CD] border border-white/15">
                  <Wifi className="h-3 w-3 text-[#F5C542]" />
                  Solo Wi-Fi
                </span>
              )}
            </>
          )}
        </div>
      </div>

      {status.downloading && (
        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-[11px] text-[#E3ECE7]">
            <span className="inline-flex items-center gap-1.5">
              <Loader2 className="h-3.5 w-3.5 animate-spin text-[#F5C542]" />
              Descargando por Wi-Fi ({status.progressDone}/{status.progressTotal} audios)…
            </span>
            <span className="font-mono-tabular font-semibold text-[#F5C542]">
              {progressPct}%
            </span>
          </div>
          <div className="h-2 w-full overflow-hidden rounded-sm bg-black/45">
            <div
              className="h-full bg-[#D4A843] transition-all duration-200"
              style={{ width: `${progressPct}%` }}
            />
          </div>
          <div className="flex justify-end">
            <button
              type="button"
              onClick={() => cancelVoicePackDownload()}
              className="inline-flex items-center gap-1 rounded-md border border-white/15 px-2.5 py-1 text-[11px] font-medium text-[#BAC8C0] hover:bg-white/10"
            >
              <X className="h-3 w-3" />
              Pausar descarga
            </button>
          </div>
        </div>
      )}

      {!status.downloading && !status.installed && (
        <div className="space-y-2">
          {isCellularBlocked && (
            <p className="rounded-lg border border-amber-500/35 bg-amber-950/35 px-2.5 py-1.5 text-[11px] text-amber-200">
              {netStatus === 'cellular'
                ? 'Conectado por datos móviles: la descarga está bloqueada hasta que uses Wi-Fi.'
                : 'Sin conexión: conéctate a una red Wi-Fi para descargar.'}
            </p>
          )}

          {needsUnknownConfirm && (
            <label className="flex items-start gap-2 rounded-lg border border-white/10 bg-black/25 px-2.5 py-1.5 text-[11px] text-[#D5E0D9] cursor-pointer">
              <input
                type="checkbox"
                checked={wifiConfirmed}
                onChange={(e) => setWifiConfirmed(e.target.checked)}
                className="mt-0.5 h-3.5 w-3.5 accent-[#D4A843]"
              />
              <span>
                Confirmo que estoy conectado a Wi-Fi (descarga protegida para evitar consumo de datos móviles).
              </span>
            </label>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2">
            <button
              type="button"
              disabled={!canStartDownload}
              onClick={() => {
                soundFx.unlock();
                downloadVoicePack({ allowUnknownWithConfirm: wifiConfirmed }).catch(() => {});
              }}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#D4A843]/50 bg-[#D4A843]/20 px-3 py-1.5 text-xs font-bold text-[#F5C542] hover:bg-[#D4A843]/30 disabled:opacity-40 disabled:cursor-not-allowed"
            >
              <Download className="h-3.5 w-3.5" />
              <span>
                {status.clipCount > 0 ? 'Continuar descarga por Wi-Fi' : 'Descargar por Wi-Fi'}
              </span>
            </button>
            <span className="text-[10px] text-[#9FB2A7]">
              Sin instalar se usa la voz ligera del dispositivo
            </span>
          </div>
        </div>
      )}

      {!status.downloading && status.installed && (
        <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
          <button
            type="button"
            onClick={() => setVoicePackEnabled(!status.enabled)}
            className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition-colors ${
              status.enabled
                ? 'border-emerald-500/45 bg-emerald-500/15 text-emerald-200'
                : 'border-white/15 bg-black/30 text-[#BAC8C0]'
            }`}
          >
            <Check className={`h-3.5 w-3.5 ${status.enabled ? 'opacity-100' : 'opacity-35'}`} />
            <span>{status.enabled ? 'Voces naturales activas' : 'Usar voz estándar'}</span>
          </button>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={handleTestVoice}
              className="inline-flex items-center gap-1 rounded-lg border border-white/15 bg-[#123022] px-2.5 py-1.5 text-xs font-semibold text-[#E3ECE7] hover:bg-white/10"
            >
              <Volume2 className="h-3.5 w-3.5 text-[#F5C542]" />
              <span>Probar</span>
            </button>
            {!status.bundledInApk && (
              <button
                type="button"
                onClick={() => {
                  uninstallVoicePack().catch(() => {});
                }}
                title="Eliminar paquete de voces del dispositivo"
                className="inline-flex items-center gap-1 rounded-lg border border-rose-400/35 bg-rose-500/10 px-2.5 py-1.5 text-xs font-semibold text-rose-200 hover:bg-rose-500/20"
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>Borrar</span>
              </button>
            )}
          </div>
        </div>
      )}

      {status.lastError && (
        <p className="text-[11px] font-medium text-amber-300">{status.lastError}</p>
      )}
    </div>
  );
};
