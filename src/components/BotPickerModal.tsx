import React from 'react';
import { Shuffle, X } from 'lucide-react';
import { BOT_PERSONALITIES } from '../shared/botPersonalities';
import { BotAvatar } from './BotAvatar';

interface BotPickerModalProps {
  open: boolean;
  seatLabel: string;
  currentBotId?: string;
  usedBotIds: string[];
  onSelect: (personalityId: string) => void;
  onSelectRandom: () => void;
  onClose: () => void;
}

export const BotPickerModal: React.FC<BotPickerModalProps> = ({
  open,
  seatLabel,
  currentBotId,
  usedBotIds,
  onSelect,
  onSelectRandom,
  onClose,
}) => {
  if (!open) return null;

  const usedElsewhere = new Set(usedBotIds.filter((id) => id !== currentBotId));

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-3 sm:p-5 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
    >
      <div className="flex max-h-[90dvh] w-full max-w-4xl flex-col rounded-2xl border border-[#D4A843]/40 bg-[#0F291D] text-[#F7F4EC] shadow-2xl">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 px-4 py-3.5 sm:px-6">
          <div>
            <h2 className="font-display text-lg sm:text-xl font-bold text-[#F5C542]">
              Elegir Jugador Bot · {seatLabel}
            </h2>
            <p className="text-xs text-[#CBD8D1]">
              Cada jugador tiene su propio estilo de engaño, lectura de cartas y apuesta.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onSelectRandom}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#D4A843]/50 bg-[#1A4732] px-3 py-1.5 text-xs font-semibold text-[#FDE68A] hover:bg-[#225B40] whitespace-nowrap"
            >
              <Shuffle className="h-3.5 w-3.5" />
              <span>Al azar</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Cerrar selector"
              className="rounded-lg border border-white/15 p-1.5 text-[#CBD8D1] hover:bg-white/10 hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2.5 overflow-y-auto p-4 sm:grid-cols-3 md:grid-cols-4 sm:p-6">
          {BOT_PERSONALITIES.map((persona) => {
            const isUsedElsewhere = usedElsewhere.has(persona.id);
            const isCurrent = currentBotId === persona.id;
            const bluffPct = Math.round(persona.trucoBluffRate * 100);
            const trapPct = Math.round(persona.slowPlayRate * 100);

            return (
              <button
                key={persona.id}
                type="button"
                disabled={isUsedElsewhere}
                onClick={() => onSelect(persona.id)}
                onTouchEnd={(e) => {
                  e.preventDefault();
                  if (!isUsedElsewhere) onSelect(persona.id);
                }}
                className={`group flex flex-col items-center rounded-xl border p-3 text-center transition-all touch-manipulation ${
                  isCurrent
                    ? 'border-[#D4A843] bg-[#18402C] ring-1 ring-[#D4A843]/60'
                    : isUsedElsewhere
                      ? 'border-white/5 bg-[#0A1C13]/60 opacity-45 cursor-not-allowed'
                      : 'border-white/10 bg-[#0B2217] hover:border-[#D4A843]/70 hover:bg-[#133625] active:bg-[#1C4632] cursor-pointer'
                }`}
              >
                <BotAvatar
                  personalityId={persona.id}
                  size="lg"
                  className="transition-transform group-hover:scale-105"
                />
                <div className="mt-2.5 w-full">
                  <div className="truncate text-sm font-bold text-[#F7F4EC]">{persona.name}</div>
                  <div className="truncate text-[11px] font-medium text-[#F5C542]">
                    {persona.archetype}
                  </div>
                  <p className="mt-1 line-clamp-2 text-[11px] leading-snug text-[#BAC8C0]">
                    {persona.tagline}
                  </p>
                </div>

                <div className="mt-2 w-full border-t border-white/10 pt-1.5 text-[10px] text-[#9FB2A7]">
                  {isUsedElsewhere ? (
                    <span className="font-semibold text-amber-300">Ya en mesa</span>
                  ) : isCurrent ? (
                    <span className="font-semibold text-[#34D399]">Seleccionado</span>
                  ) : (
                    <span className="font-mono-tabular">
                      Engaño {bluffPct}% · Cebo {trapPct}%
                    </span>
                  )}
                </div>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
};
