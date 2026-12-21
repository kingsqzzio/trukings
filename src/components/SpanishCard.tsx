import React, { useEffect, useState } from 'react';
import type { Card, Suit } from '../shared/trucoTypes';
import { type DeckStyle, useDeckStyle } from '../utils/deckTheme';

interface SpanishCardProps {
  card?: Card;
  vira?: Card | null;
  faceDown?: boolean;
  blankWhite?: boolean;
  size?: 'xxs' | 'xs' | 'sm' | 'play' | 'md' | 'lg';
  deckStyle?: DeckStyle;
  clickable?: boolean;
  disabled?: boolean;
  selected?: boolean;
  peekLabel?: string;
  onClick?: () => void;
  className?: string;
}

const CARD_BACK_URL = '/trukings/src/assets/images/spanish_card_back_1796098079303.jpg';
const WIKIMEDIA_SPRITE_URL = '/trukings/decks/wikimedia/baraja_completa.png';
const WIKIMEDIA_W = 2496;
const WIKIMEDIA_H = 1595;
const WIKIMEDIA_CARD_W = 207;
const WIKIMEDIA_CELL_W = 208;
const WIKIMEDIA_CELL_H = 319;

const WIKIMEDIA_SUIT_ROW: Record<Suit, number> = {
  oros: 0,
  copas: 1,
  espadas: 2,
  bastos: 3,
};

const SIZE_CLASSES = {
  xxs: 'w-8 h-12 sm:w-9 sm:h-13.5 rounded',
  xs: 'w-13 h-19.5 sm:w-14 sm:h-21 rounded-md',
  sm: 'w-16 h-24 sm:w-18 sm:h-27 rounded-lg',
  play: 'w-20 h-30 sm:w-22 sm:h-33 rounded-xl',
  md: 'w-22 h-33 sm:w-24 sm:h-36 rounded-xl',
  lg: 'w-24 h-36 sm:w-28 sm:h-42 rounded-xl',
};

const SUIT_COLORS: Record<Suit, { primary: string; secondary: string; text: string }> = {
  oros: { primary: '#D99B16', secondary: '#9E6B08', text: '#8C5B04' },
  copas: { primary: '#B91C1C', secondary: '#7F1D1D', text: '#991B1B' },
  espadas: { primary: '#1D4ED8', secondary: '#1E3A8A', text: '#1E3A8A' },
  bastos: { primary: '#15803D', secondary: '#14532D', text: '#166534' },
};

function SuitGlyph({ suit, className = 'w-6 h-6' }: { suit: Suit; className?: string }) {
  if (suit === 'oros') {
    return (
      <svg viewBox="0 0 36 36" className={className} aria-hidden="true">
        <circle cx="18" cy="18" r="14" fill="#F5C542" stroke="#9E6B08" strokeWidth="2.2" />
        <circle cx="18" cy="18" r="9.5" fill="none" stroke="#9E6B08" strokeWidth="1.2" strokeDasharray="2 2" />
        <circle cx="18" cy="18" r="4.5" fill="#D99B16" />
      </svg>
    );
  }
  if (suit === 'copas') {
    return (
      <svg viewBox="0 0 36 36" className={className} aria-hidden="true">
        <path
          d="M9 7h18l-2 10c-.6 3-3.4 5.2-7 5.2s-6.4-2.2-7-5.2L9 7z"
          fill="#DC2626"
          stroke="#7F1D1D"
          strokeWidth="1.8"
          strokeLinejoin="round"
        />
        <rect x="16" y="22" width="4" height="6" fill="#B91C1C" />
        <path d="M11 29h14l1 2.5H10L11 29z" fill="#991B1B" stroke="#7F1D1D" strokeWidth="1.2" />
      </svg>
    );
  }
  if (suit === 'espadas') {
    return (
      <svg viewBox="0 0 36 36" className={className} aria-hidden="true">
        <path
          d="M18 3l3.2 7.5-1.5 13.5h-3.4L14.8 10.5 18 3z"
          fill="#2563EB"
          stroke="#1E3A8A"
          strokeWidth="1.6"
          strokeLinejoin="round"
        />
        <path d="M10 23.5c2.5 1.8 13.5 1.8 16 0" fill="none" stroke="#D99B16" strokeWidth="2.6" strokeLinecap="round" />
        <rect x="16.5" y="24.5" width="3" height="6" rx="1" fill="#78350F" />
        <circle cx="18" cy="31.5" r="2.2" fill="#D99B16" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 36 36" className={className} aria-hidden="true">
      <path
        d="M15.5 31L13.8 12c-.2-3.5 1.7-6.5 4.2-6.5s4.4 3 4.2 6.5L20.5 31h-5z"
        fill="#15803D"
        stroke="#14532D"
        strokeWidth="1.8"
        strokeLinejoin="round"
      />
      <path d="M13 15l3 1.5M23 18l-3 1.5M13.5 23l3 1.2" stroke="#14532D" strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  );
}

function getWikimediaSpriteStyle(col: number, row: number): React.CSSProperties {
  const xOffset = col * WIKIMEDIA_CELL_W + 0.5;
  const yOffset = row * WIKIMEDIA_CELL_H + 2;
  return {
    width: `${(WIKIMEDIA_W / WIKIMEDIA_CARD_W) * 100}%`,
    height: 'auto',
    aspectRatio: `${WIKIMEDIA_W} / ${WIKIMEDIA_H}`,
    maxWidth: 'none',
    transform: `translate(${-(xOffset / WIKIMEDIA_W) * 100}%, ${-(yOffset / WIKIMEDIA_H) * 100}%)`,
  };
}

function getCardImageSrc(card: Card, deck: DeckStyle): string {
  if (deck === 'github') return `/trukings/decks/github/${card.rank}_${card.suit}.svg`;
  if (deck === 'foto') return `/trukings/decks/foto/${card.rank}_${card.suit}.jpg`;
  return `/trukings/cards/${card.rank}_${card.suit}.png`;
}

export const SpanishCard: React.FC<SpanishCardProps> = ({
  card,
  faceDown = false,
  blankWhite = false,
  size = 'md',
  deckStyle,
  clickable = false,
  disabled = false,
  selected = false,
  peekLabel,
  onClick,
  className = '',
}) => {
  const [globalDeck] = useDeckStyle();
  const activeDeck = deckStyle ?? globalDeck;
  const [backImgFailed, setBackImgFailed] = useState(false);
  const [frontImgFailed, setFrontImgFailed] = useState(false);

  useEffect(() => {
    setFrontImgFailed(false);
    setBackImgFailed(false);
  }, [activeDeck, card?.id]);

  const baseDims = SIZE_CLASSES[size];

  if (blankWhite) {
    return (
      <div
        role="img"
        aria-label="Carta tapada blanca"
        className={`relative select-none overflow-hidden border border-[#CBD5E1] bg-white shadow-lg transition-transform duration-150 ${baseDims} ${className}`}
      />
    );
  }

  if (faceDown || !card) {
    return (
      <div
        className={`relative select-none overflow-hidden border border-[#C9A86A]/55 bg-[#5F1219] shadow-lg transition-transform duration-150 ${baseDims} ${className}`}
      >
        {!backImgFailed ? (
          activeDeck === 'wikimedia' ? (
            <img
              src={WIKIMEDIA_SPRITE_URL}
              alt="Reverso de carta española"
              referrerPolicy="no-referrer"
              onError={() => setBackImgFailed(true)}
              draggable={false}
              className="pointer-events-none absolute top-0 left-0 select-none"
              style={getWikimediaSpriteStyle(1, 4)}
            />
          ) : (
            <img
              src={CARD_BACK_URL}
              alt="Reverso de carta española"
              referrerPolicy="no-referrer"
              onError={() => setBackImgFailed(true)}
              className="h-full w-full scale-[1.14] object-cover"
            />
          )
        ) : (
          <div className="flex h-full w-full items-center justify-center bg-[#5F1219] p-1">
            <div className="h-full w-full rounded border border-[#D4A843]/60 bg-[radial-gradient(circle_at_center,#7E1A23_0%,#470C12_100%)]" />
          </div>
        )}
      </div>
    );
  }

  const palette = SUIT_COLORS[card.suit];
  const cardImgSrc = getCardImageSrc(card, activeDeck);
  const isInteractive = clickable && Boolean(onClick);

  const innerContent = (
    <>
      {!frontImgFailed ? (
        activeDeck === 'wikimedia' ? (
          <img
            src={WIKIMEDIA_SPRITE_URL}
            alt={`${card.rank} de ${card.suit}`}
            referrerPolicy="no-referrer"
            onError={() => setFrontImgFailed(true)}
            draggable={false}
            className="pointer-events-none absolute top-0 left-0 select-none"
            style={getWikimediaSpriteStyle(card.rank - 1, WIKIMEDIA_SUIT_ROW[card.suit])}
          />
        ) : (
          <img
            src={cardImgSrc}
            alt={`${card.rank} de ${card.suit}`}
            referrerPolicy="no-referrer"
            onError={() => setFrontImgFailed(true)}
            draggable={false}
            className={`h-full w-full select-none ${
              activeDeck === 'github' ? 'object-contain bg-white' : 'object-cover'
            }`}
          />
        )
      ) : (
        <img
          src={`/trukings/decks/foto/${card.rank}_${card.suit}.jpg`}
          alt={`${card.rank} de ${card.suit}`}
          referrerPolicy="no-referrer"
          draggable={false}
          className="h-full w-full select-none object-cover"
        />
      )}

      {/* Partner peek label */}
      {peekLabel && (
        <span className="pointer-events-none absolute bottom-0.5 left-0.5 rounded bg-[#0F5132]/95 px-1 py-0.5 text-[8px] font-bold text-[#A7F3D0] shadow">
          {peekLabel}
        </span>
      )}
    </>
  );

  const containerClasses = `group relative overflow-hidden bg-white text-left shadow-xl transition-all duration-150 ${baseDims} border border-[#D8CEBA] ${
    isInteractive
      ? 'cursor-pointer hover:-translate-y-2 hover:shadow-2xl active:translate-y-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#F5C542]'
      : 'cursor-default'
  } ${disabled ? 'opacity-65' : ''} ${selected ? '-translate-y-2.5 ring-2 ring-[#10B981]' : ''} ${className}`;

  if (isInteractive) {
    return (
      <button
        type="button"
        disabled={disabled}
        onClick={onClick}
        aria-label={`${card.rank} de ${card.suit}`}
        className={containerClasses}
      >
        {innerContent}
      </button>
    );
  }

  return (
    <div
      role="img"
      aria-label={`${card.rank} de ${card.suit}`}
      className={containerClasses}
    >
      {innerContent}
    </div>
  );
};
