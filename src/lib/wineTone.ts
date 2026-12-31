/** Farbwelt je Weinfarbe: Fläche und dazu gut lesbare Schrift */
export interface WineTone {
  bg: string;
  fg: string;
}

const TONES: Record<string, WineTone> = {
  Rot: { bg: '#6b1226', fg: '#ffffff' },
  Weiß: { bg: '#e8c94f', fg: '#2a2408' },
  Rosé: { bg: '#f0a5a2', fg: '#3b1214' },
  Orange: { bg: '#e08a35', fg: '#2b1503' },
};

const NEUTRAL: WineTone = { bg: '#8fb0a2', fg: '#122e25' };

export const wineTone = (farbe?: string): WineTone => (farbe && TONES[farbe]) || NEUTRAL;
