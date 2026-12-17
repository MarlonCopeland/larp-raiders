/** Glowing, unlit materials for effects, registered on first use per color. */
import { ViroMaterials } from '@reactvision/react-viro';

const made = new Set<string>();

/** A material name for a solid glowing color like '#FFB524'. */
export function glow(hex: string, alpha = 1): string {
  const name = `glow_${hex.replace('#', '')}_${Math.round(alpha * 100)}`;
  if (!made.has(name)) {
    made.add(name);
    const n = parseInt(hex.slice(1, 7), 16);
    const rgba = `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${alpha})`;
    ViroMaterials.createMaterials({
      [name]: { diffuseColor: rgba, lightingModel: 'Constant', blendMode: alpha < 1 ? 'Add' : 'None' },
    } as any);
  }
  return name;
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
} as any);
