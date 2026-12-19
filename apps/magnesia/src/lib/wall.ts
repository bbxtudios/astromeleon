/** La pared en datos: la usan la web para pintarla y el editor del panel para montarla. */
export const WALL = { width: 1000, height: 700 };

export type HoldShape = 'jug' | 'crimp' | 'sloper' | 'pinch' | 'foot';
export interface Hold {
  x: number;
  y: number;
  shape: HoldShape;
  /** Giro en grados. */
  turn: number;
  role?: 'start' | 'top';
}

/** Silueta centrada en 0,0 y la línea que le da volumen. */
export const SHAPES: Record<HoldShape, { label: string; outline: string; edge: string }> = {
  jug: {
    label: 'Cazo',
    outline: 'M-46 4C-50-22-28-36 2-34 30-32 50-18 46 8 42 30 22 34-2 33-26 32-43 26-46 4Z',
    edge: 'M-34-4C-18-20 18-21 33-5',
  },
  crimp: {
    label: 'Regleta',
    outline: 'M-42 5C-43-8-30-15 0-16 29-17 43-9 41 5 39 15 22 16 0 16-25 16-40 15-42 5Z',
    edge: 'M-32-4C-14-9 14-9 31-4',
  },
  sloper: {
    label: 'Romo',
    outline: 'M-56 22C-58-20-30-48 4-48 38-48 60-18 56 22 52 35-52 37-56 22Z',
    edge: 'M-38-6C-28-28-8-36 12-34',
  },
  pinch: {
    label: 'Pinza',
    outline:
      'M-18-44C-6-54 14-50 18-34 22-16 10-6 12 8 14 26 24 38 10 48-4 56-22 48-22 32-22 14-12 8-14-8-16-22-28-34-18-44Z',
    edge: 'M-8-36C2-40 8-34 8-26',
  },
  foot: {
    label: 'Pie',
    outline: 'M-17 4C-19-10-6-17 4-15 17-13 21-2 17 9 11 17-15 17-17 4Z',
    edge: 'M-9-4C-4-9 4-9 9-5',
  },
};

export const CIRCUITS = {
  amarillo: { label: 'Amarillo', grade: '3 – 4', fill: '#ffc81f', shade: '#d89a00' },
  verde: { label: 'Verde', grade: '4 – 5+', fill: '#35cf7d', shade: '#159353' },
  naranja: { label: 'Naranja', grade: '5+ – 6A+', fill: '#ff7d2b', shade: '#c9500a' },
  rosa: { label: 'Rosa', grade: '6B – 6C', fill: '#ff6ba8', shade: '#cc2f74' },
  blanco: { label: 'Blanco', grade: '6C+ – 7B', fill: '#f5f3ec', shade: '#b9b4a4' },
  negro: { label: 'Negro', grade: '7B+ y más', fill: '#1b1d2b', shade: '#000000' },
} as const;
export type Circuit = keyof typeof CIRCUITS;

export const SECTORS = {
  desplome: 'Desplome',
  placa: 'Placa',
  cueva: 'Cueva',
} as const;
export type Sector = keyof typeof SECTORS;

export const holdTransform = (hold: Hold) =>
  `translate(${hold.x} ${hold.y}) rotate(${hold.turn})`;
