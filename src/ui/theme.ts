/**
 * DEAD SIGNAL theme: "salvaged-tech holo". Deep navy panels with chamfered
 * corners and cyan edges, signal-amber actions, magenta for World Eater threats.
 * Fonts: Orbitron (display/numbers) and Rajdhani (UI labels); body uses system.
 */
export const T = {
  bg: '#0B0F17',
  bgDeep: '#06080D',
  panel: '#121A27',
  panelHi: '#1A2536',
  panelLo: '#0E1520',
  edge: '#36E2F4', // holo cyan
  edgeDim: '#1E6E7A',
  line: '#233247',
  text: '#EAF4FF',
  dim: '#8DA2BD',
  faint: '#53657F',
  amber: '#FFB524', // signal / primary
  amberDeep: '#C27D00',
  threat: '#FF3DA6', // World Eaters
  danger: '#FF4D5E',
  good: '#3EE08F',
  shield: '#3D8BFF',
  xp: '#B98CFF',
  scrip: '#FFD45C',
  ember: '#FF7A2F',
  tide: '#20C7C7',
} as const;

export const FONT = {
  display: 'Orbitron_800ExtraBold',
  displayBold: 'Orbitron_700Bold',
  displayMed: 'Orbitron_500Medium',
  ui: 'Rajdhani_600SemiBold',
  uiBold: 'Rajdhani_700Bold',
  uiMed: 'Rajdhani_500Medium',
} as const;

export const SPACE = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32 } as const;
export const RADIUS = { sm: 6, md: 10, lg: 16 } as const;
/** Size of the cut corners on panels and buttons. */
export const CHAMFER = 12;
