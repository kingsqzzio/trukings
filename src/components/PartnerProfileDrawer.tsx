import React from 'react';
import { Download, LogOut, RotateCcw, X } from 'lucide-react';
import type { PartnerProfile } from '../shared/trucoTypes';

interface PartnerProfileDrawerProps {
  open: boolean;
  profile: PartnerProfile | null;
  onClose: () => void;
  onReset: () => void;
}

function MetricRow({
  label,
  value,
  hint,
  barColor,
}: {
  label: string;
  value: number;
  hint: string;
  barColor: string;
}) {
  const pct = Math.round(value * 100);
  return (
    <div className="space-y-1.5 border-b border-white/10 pb-3.5 last:border-none">
      <div className="flex items-baseline justify-between gap-2">
        <span className="text-sm font-semibold text-[#F7F4EC]">{label}</span>
        <span className="font-mono-tabular text-sm font-semibold text-[#F5C542]">{pct}%</span>
      </div>
      <div className="h-2 w-full overflow-hidden rounded-sm bg-black/35">
        <div
          className="h-full transition-all duration-300"
          style={{ width: `${pct}%`, backgroundColor: barColor }}
        />
      </div>
      <p className="text-xs leading-relaxed text-[#BAC8C0]">{hint}</p>
    </div>
  );
}

export const PartnerProfileDrawer: React.FC<PartnerProfileDrawerProps> = ({
  open,
  profile,
  onClose,
  onReset,
}) => {
  if (!open || !profile) return null;

  const nativeBridge = typeof window !== 'undefined' ? window.TruKingsNative : undefined;

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-black/65 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="ai-profile-title"
    >
      <div className="flex h-full w-full max-w-md flex-col justify-between overflow-y-auto border-l border-[#D4A843]/25 bg-[#0F271B] p-6 text-[#F7F4EC] shadow-2xl">
        <div>
          <div className="flex items-center justify-between border-b border-white/10 pb-4">
            <div>
              <h2 id="ai-profile-title" className="font-display text-xl font-bold text-[#F5C542]">
                IA Adaptativa del Compañero
              </h2>
              <p className="mt-0.5 text-xs text-[#BAC8C0]">
                {profile.hands_observed} manos observadas · {profile.matches_won}/{profile.matches_played} victorias
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Cerrar panel de IA"
              className="flex h-10 w-10 items-center justify-center rounded-lg border border-white/15 text-[#F7F4EC] hover:bg-white/10"
            >
              <X className="h-5 w-5" />
            </button>
          </div>

          <div className="mt-5 rounded-xl border border-[#D4A843]/25 bg-[#153526] p-4">
            <div className="text-xs font-semibold tracking-wide text-[#F5C542]">
              Estrategia activa del compañero bot
            </div>
            <p className="mt-1.5 text-sm leading-relaxed text-[#E7EFEA]">
              {profile.last_adaptation_note}
            </p>
          </div>

          <div className="mt-6 space-y-4">
            <MetricRow
              label="Índice de Engaño (Bluff Rate)"
              value={profile.bluff_rate}
              barColor="#F59E0B"
              hint="Mide cuánto cantas Truco/Envido o respondes alto con cartas bajas. Si sube, el bot apoya apuestas bajas pero evita subir a Retruco o Vale Nueve sin cartas reales."
            />
            <MetricRow
              label="Tendencia a Salir a Ley"
              value={profile.ley_tendency}
              barColor="#10B981"
              hint="Registra si ocultas Flores hasta la segunda baza. Si es alta, el bot no asume mano vacía cuando dices No Quiero al Envido en primera ronda."
            />
            <MetricRow
              label="Agresividad de Apuesta"
              value={profile.aggression_score}
              barColor="#EF4444"
              hint="Si eres conservador, el bot toma iniciativa envidando y cantando; si eres agresivo, el bot guarda cartas altas para cubrir tus bazas."
            />
            <MetricRow
              label="Confiabilidad en Consultas"
              value={profile.query_trust}
              barColor="#38BDF8"
              hint="Compara tus respuestas en mesa con las cartas reales al final de la mano para calibrar el peso de tus consejos."
            />
          </div>

          {nativeBridge && (
            <div className="mt-6 rounded-xl border border-white/15 bg-[#0A1E14] p-4 space-y-3">
              <div className="flex items-center justify-between text-xs text-[#BAC8C0]">
                <span>Cuenta: {profile.userEmail}</span>
                <span>APK {nativeBridge.getAppVersion?.() || ''}</span>
              </div>
              <div className="flex flex-wrap gap-2">
                {nativeBridge.checkForUpdates && (
                  <button
                    type="button"
                    onClick={() => nativeBridge.checkForUpdates?.()}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[#D4A843]/40 bg-[#D4A843]/15 px-3 py-2 text-xs font-semibold text-[#F5C542] hover:bg-[#D4A843]/25"
                  >
                    <Download className="h-3.5 w-3.5" />
                    Buscar actualización
                  </button>
                )}
                {nativeBridge.signOut && (
                  <button
                    type="button"
                    onClick={() => nativeBridge.signOut?.()}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-red-400/35 bg-red-500/10 px-3 py-2 text-xs font-semibold text-red-200 hover:bg-red-500/20"
                  >
                    <LogOut className="h-3.5 w-3.5" />
                    Cerrar sesión Google
                  </button>
                )}
              </div>
            </div>
          )}
        </div>

        <div className="mt-6 flex items-center justify-between border-t border-white/10 pt-4">
          <button
            type="button"
            onClick={onReset}
            className="inline-flex items-center gap-2 rounded-lg border border-white/20 px-4 py-2.5 text-xs font-semibold text-[#E7EFEA] transition-colors hover:bg-white/10 whitespace-nowrap"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Reiniciar Perfil IA
          </button>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg bg-[#D4A843] px-5 py-2.5 text-xs font-semibold text-[#0D2117] hover:bg-[#E2B957] whitespace-nowrap"
          >
            Cerrar
          </button>
        </div>
      </div>
    </div>
  );
};
