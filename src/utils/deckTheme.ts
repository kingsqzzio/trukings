import { useEffect, useState } from 'react';

export type DeckStyle = 'wikimedia' | 'github' | 'foto' | 'classic';

export interface DeckOption {
  id: DeckStyle;
  name: string;
  subtitle: string;
}

export const DECK_OPTIONS: DeckOption[] = [
  {
    id: 'wikimedia',
    name: 'Wikimedia SVG',
    subtitle: 'Baraja vectorial nitida',
  },
  {
    id: 'github',
    name: 'GitHub Vector',
    subtitle: 'Trazado SVG tradicional',
  },
  {
    id: 'foto',
    name: 'Fournier Foto HD',
    subtitle: 'Baraja fisica Vitoria',
  },
  {
    id: 'classic',
    name: 'Fournier Clasico',
    subtitle: 'Mazo original TruKings',
  },
];

const STORAGE_KEY = 'trukings_deck_style';
const VALID_STYLES = new Set<DeckStyle>(['wikimedia', 'github', 'foto', 'classic']);
const listeners = new Set<(style: DeckStyle) => void>();

export function getDeckStyle(): DeckStyle {
  try {
    const raw = localStorage.getItem(STORAGE_KEY) as DeckStyle | null;
    if (raw && VALID_STYLES.has(raw)) {
      return raw;
    }
  } catch {
    // Ignore storage access errors
  }
  return 'wikimedia';
}

export function setDeckStyle(style: DeckStyle): void {
  try {
    localStorage.setItem(STORAGE_KEY, style);
  } catch {
    // Ignore storage quota errors
  }
  listeners.forEach((cb) => cb(style));
}

export function useDeckStyle(): [DeckStyle, (style: DeckStyle) => void] {
  const [style, setStyle] = useState<DeckStyle>(() => getDeckStyle());

  useEffect(() => {
    const onUpdate = (next: DeckStyle) => setStyle(next);
    listeners.add(onUpdate);
    return () => {
      listeners.delete(onUpdate);
    };
  }, []);

  return [style, setDeckStyle];
}
