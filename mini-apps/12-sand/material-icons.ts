export const MATERIAL_ICONS = {
  sand: {
    primary: 'M10 2h2v2h-2zM16 6h2v2h-2zM10 8h4v2h2v2h2v2h2v2h2v4H2v-4h2v-2h2v-2h2v-2h2z',
    detail: 'M8 14h2v2H8zM14 16h2v2h-2zM4 18h2v2H4z',
    dark: '#f2c968', light: '#8a5700', highlight: '#fff1bc',
  },
  water: {
    primary: 'M10 2h4v4h2v2h2v4h2v6h-2v2h-2v2H8v-2H6v-2H4v-6h2V8h2V6h2z',
    detail: 'M8 12h2v6h4v2H8v-2H6v-4h2z',
    dark: '#6bb7ff', light: '#1266ad', highlight: '#cceaff',
  },
  fire: {
    primary: 'M12 2h2v6h2V6h2v4h2v4h2v4h-2v2h-2v2H6v-2H4v-2H2v-6h2V8h2v4h2V6h2V4h2z',
    detail: 'M12 12h2v4h2v4h-2v2h-4v-2H8v-4h2v-2h2z',
    dark: '#ff9468', light: '#b43c13', highlight: '#ffe2a3',
  },
  acid: {
    primary: 'M4 2h4v4H4zM14 6h4v4h-4zM8 10h2v2H8zM4 14h16v2h2v4h-2v2H4v-2H2v-4h2z',
    detail: 'M6 16h4v2H6zM14 18h4v2h-4z',
    dark: '#b9ec75', light: '#44710c', highlight: '#e4ffbd',
  },
  powder: {
    primary: 'M16 2h2v2h2v2h-2v2h-2V6h-2V4h2zM8 8h2v2H8zM4 12h4v4H4zM10 12h4v4h-4zM16 12h2v2h-2zM2 18h4v4H2zM8 18h4v4H8zM14 18h4v4h-4zM20 18h2v2h-2z',
    detail: 'M16 4h2v2h-2z',
    dark: '#dda4e4', light: '#8b3b94', highlight: '#ffe0ff',
  },
  wall: {
    primary: 'M2 4h8v4H2zM12 4h10v4H12zM2 10h4v4H2zM8 10h10v4H8zM20 10h2v4h-2zM2 16h8v4H2zM12 16h10v4H12z',
    detail: 'M2 4h8v2H2zM12 4h10v2H12z',
    dark: '#bac3ce', light: '#596573', highlight: '#eff4fa',
  },
  steam: {
    primary: 'M6 2h2v4H6v4h2v4H6v4H4v-4h2v-4H4V6h2zM16 2h2v4h-2v4h2v4h-2v4h-2v-4h2v-4h-2V6h2zM2 20h20v2H2z',
    detail: 'M10 6h2v2h-2zM20 14h2v2h-2z',
    dark: '#c0dce1', light: '#456d78', highlight: '#f0fbff',
  },
  eraser: {
    primary: 'M12 2h6v2h2v2h2v6h-2v2h-2v2h-2v2h-2v2h-2v2H6v-2H4v-2H2v-6h2v-2h2V8h2V6h2V4h2z',
    detail: 'M6 10h2v2h2v2h2v2h2v2h-2v2H6v-2H4v-6h2z',
    dark: '#d0c5ed', light: '#66518c', highlight: '#f6edff',
  },
} as const

export type MaterialIconName = keyof typeof MATERIAL_ICONS
