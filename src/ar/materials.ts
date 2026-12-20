/**
 * Materials for the AR scene.
 *  - glow(hex, a)       unlit glowing color (effects, beams, eyes)
 *  - holo(hex, a)       additive holo-grid (holo-tags, power-ups, shields)
 *  - ring(hex, a)       additive soft ring decal (ground rings, pulses)
 *  - skin(tex, hex)     lit textured surface tinted by a color (bot bodies, bosses, props)
 *  - named textured materials below ('m_*') for fixed props.
 * Every helper registers on first use and returns the material name (fallback: the raid scene
 * pre-registers everything reachable from static data, see materialPrewarm.ts).
 * Materials with bloomThreshold < 1 glow when the navigator has bloomEnabled.
 */
import { ViroMaterials } from '@reactvision/react-viro';

export const TEX = {
  metal: require('../../assets/textures/metal_panel.png'),
  rust: require('../../assets/textures/rust.png'),
  chitin: require('../../assets/textures/chitin.png'),
  choir: require('../../assets/textures/choir_plate.png'),
  wood: require('../../assets/textures/chest_wood.png'),
  hazard: require('../../assets/textures/hazard_stripes.png'),
  holo: require('../../assets/textures/holo_grid.png'),
  ring: require('../../assets/textures/glow_ring.png'),
  zone: require('../../assets/textures/zone_wall.png'),
  crack: require('../../assets/textures/crack_decal.png'),
  rift: require('../../assets/textures/rift_decal.png'),
  telegraph: require('../../assets/textures/telegraph_disc.png'),
  weak: require('../../assets/textures/weak_point.png'),
} as const;
export type TexName = keyof typeof TEX;

const made = new Set<string>();
/** While prewarming, definitions are collected here and sent to native in one call. */
let batch: Record<string, unknown> | null = null;
function register(name: string, def: () => Record<string, unknown>): string {
  if (!made.has(name)) {
    made.add(name);
    if (batch) batch[name] = def();
    else ViroMaterials.createMaterials({ [name]: def() } as any);
  }
  return name;
}

/** Runs `fn` (which calls the helpers below) and registers everything it asked for in one native call. */
export function registerBatch(fn: () => void): number {
  const b: Record<string, unknown> = {};
  batch = b;
  try {
    fn();
  } finally {
    batch = null;
  }
  const n = Object.keys(b).length;
  if (n) ViroMaterials.createMaterials(b as any);
  return n;
}

export function rgba(hex: string, alpha = 1): string {
  const n = parseInt(hex.slice(1, 7), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${alpha})`;
}
const key = (hex: string, alpha: number) => `${hex.replace('#', '')}_${Math.round(alpha * 100)}`;

/** A material name for a solid glowing color like '#FFB524'. */
export function glow(hex: string, alpha = 1): string {
  return register(`glow_${key(hex, alpha)}`, () => ({
    diffuseColor: rgba(hex, alpha),
    lightingModel: 'Constant',
    blendMode: alpha < 1 ? 'Add' : 'None',
    bloomThreshold: 0.4,
  }));
}

/** Additive holo-grid tinted by a color. */
export function holo(hex: string, alpha = 0.8): string {
  return register(`holo_${key(hex, alpha)}`, () => ({
    diffuseTexture: TEX.holo,
    diffuseColor: rgba(hex, alpha),
    lightingModel: 'Constant',
    blendMode: 'Add',
    cullMode: 'None',
    writesToDepthBuffer: false,
    wrapS: 'Repeat',
    wrapT: 'Repeat',
    bloomThreshold: 0.5,
  }));
}

/** Soft glowing ring decal (glow_ring.png) tinted by a color. */
export function ring(hex: string, alpha = 0.9): string {
  return register(`ring_${key(hex, alpha)}`, () => ({
    diffuseTexture: TEX.ring,
    diffuseColor: rgba(hex, alpha),
    lightingModel: 'Constant',
    blendMode: 'Add',
    cullMode: 'None',
    writesToDepthBuffer: false,
    bloomThreshold: 0.5,
  }));
}

/** A lit, textured surface tinted by a color (white = the texture as painted). */
export function skin(tex: TexName, hex = '#FFFFFF', shininess = 0.4): string {
  return register(`skin_${tex}_${key(hex, 1)}_${Math.round(shininess * 10)}`, () => ({
    diffuseTexture: TEX[tex],
    diffuseColor: hex,
    lightingModel: 'Blinn',
    shininess,
    wrapS: 'Repeat',
    wrapT: 'Repeat',
  }));
}

/** An emissive textured surface (glows, unlit) tinted by a color. */
export function emissive(tex: TexName, hex = '#FFFFFF', alpha = 1): string {
  return register(`emis_${tex}_${key(hex, alpha)}`, () => ({
    diffuseTexture: TEX[tex],
    diffuseColor: rgba(hex, alpha),
    lightingModel: 'Constant',
    blendMode: alpha < 1 ? 'Add' : 'None',
    cullMode: 'None',
    bloomThreshold: 0.3,
  }));
}

/** A flat decal (alpha-blended, no depth writes) such as cracks and rifts, tinted. */
export function decal(tex: TexName, hex = '#FFFFFF', alpha = 1, additive = false): string {
  return register(`decal_${tex}_${key(hex, alpha)}_${additive ? 'a' : 'b'}`, () => ({
    diffuseTexture: TEX[tex],
    diffuseColor: rgba(hex, alpha),
    lightingModel: 'Constant',
    blendMode: additive ? 'Add' : 'Alpha',
    cullMode: 'None',
    writesToDepthBuffer: false,
    bloomThreshold: additive ? 0.5 : 1,
  }));
}

/** Plain lit color (no texture). */
export function paint(hex: string, shininess = 0.3): string {
  return register(`paint_${key(hex, 1)}_${Math.round(shininess * 10)}`, () => ({
    diffuseColor: hex,
    lightingModel: 'Blinn',
    shininess,
  }));
}

/** See-through dark material (shades, sinkholes, tar). */
export function shadow(hex: string, alpha: number): string {
  return register(`shadow_${key(hex, alpha)}`, () => ({
    diffuseColor: rgba(hex, alpha),
    lightingModel: 'Constant',
    blendMode: 'Alpha',
    writesToDepthBuffer: false,
  }));
}

ViroMaterials.createMaterials({
  botFlash: { diffuseColor: '#FFFFFF', lightingModel: 'Constant' },
  gunMetal: { diffuseColor: '#3A3F4A', lightingModel: 'Blinn', shininess: 0.6 },
  gunDark: { diffuseColor: '#1E2128', lightingModel: 'Blinn' },
  gunWood: { diffuseColor: '#6B4A2E', lightingModel: 'Lambert' },
  gunSkin: { diffuseColor: '#E0A97E', lightingModel: 'Lambert' },
  gunCeramic: { diffuseColor: '#D8D2C4', lightingModel: 'Blinn' },
  muzzleFlash: {
    diffuseTexture: require('../../assets/fx/muzzle.png'),
    lightingModel: 'Constant',
    blendMode: 'Add',
  },
  // Fixed props.
  m_wood: { diffuseTexture: TEX.wood, lightingModel: 'Blinn', shininess: 0.15 },
  m_metal: { diffuseTexture: TEX.metal, lightingModel: 'Blinn', shininess: 0.6 },
  m_rust: { diffuseTexture: TEX.rust, lightingModel: 'Blinn', shininess: 0.2 },
  m_chitin: { diffuseTexture: TEX.chitin, lightingModel: 'Blinn', shininess: 0.7 },
  m_choir: { diffuseTexture: TEX.choir, lightingModel: 'Constant', bloomThreshold: 0.6 },
  m_hazard: { diffuseTexture: TEX.hazard, lightingModel: 'Blinn', shininess: 0.3, wrapS: 'Repeat', wrapT: 'Repeat' },
  m_dark: { diffuseColor: '#15181E', lightingModel: 'Blinn', shininess: 0.5 },
  m_tar: { diffuseColor: 'rgba(8,8,10,0.92)', lightingModel: 'Blinn', shininess: 0.9, blendMode: 'Alpha' },
  m_pit: { diffuseColor: 'rgba(0,0,0,0.88)', lightingModel: 'Constant', blendMode: 'Alpha', writesToDepthBuffer: false },
  m_weak: { diffuseTexture: TEX.weak, lightingModel: 'Constant', blendMode: 'Add', bloomThreshold: 0.1 },
  m_weakDead: { diffuseColor: '#222222', lightingModel: 'Blinn' },
  m_zone: {
    diffuseTexture: TEX.zone,
    lightingModel: 'Constant',
    blendMode: 'Add',
    cullMode: 'None',
    writesToDepthBuffer: false,
    wrapS: 'Repeat',
    wrapT: 'Repeat',
  },
  m_telegraph: { diffuseTexture: TEX.telegraph, lightingModel: 'Constant', blendMode: 'Add', cullMode: 'None', writesToDepthBuffer: false },
  m_telegraphFill: {
    diffuseTexture: TEX.telegraph,
    diffuseColor: 'rgba(255,120,60,0.9)',
    lightingModel: 'Constant',
    blendMode: 'Add',
    cullMode: 'None',
    writesToDepthBuffer: false,
  },
  m_barFrame: { diffuseColor: 'rgba(6,8,13,0.85)', lightingModel: 'Constant', blendMode: 'Alpha' },
  m_barEmpty: { diffuseColor: 'rgba(40,50,65,0.9)', lightingModel: 'Constant', blendMode: 'Alpha' },
} as any);
