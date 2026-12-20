/**
 * Registers, up front, every material the raid scene can ask for from static data
 * (rarities, teams, crews, bots, bosses, power-ups, effect colors) so none is created
 * lazily during render. On Android a material created in the same pass as the node that
 * uses it can lose the race ("Unknown Material Name"). The helpers in materials.ts still
 * register on first use as a fallback for anything not covered here.
 *
 * Each block mirrors one render site (component + alpha it uses); keep them in step.
 */
import { BOSS_INFO } from '../game/bosses';
import { BOT_INFO } from '../game/bots';
import { RARITY_INFO } from '../game/items';
import { BOSS_INTRO } from '../game/lore';
import { BossId, BotKind, EmergeKind, TEAM_INFO } from '../game/types';
import { T } from '../ui/theme';
import { decal, glow, holo, paint, registerBatch, ring, shadow, skin } from './materials';
import { PHASE_COLORS } from './models/Bosses';
import { accentMat, bodyMat, eyeColor } from './models/Bots';
import { POWERUP_STYLE } from './models/PowerUps';
import { EMERGE_COLOR } from './models/Telegraphs';

/** Same materials as <GroundRing color alpha pulse />. */
function groundRing(color: string, alpha: number, pulse: boolean) {
  ring(color, alpha);
  if (pulse) ring(color, alpha * 0.7);
}
/** Same materials as <LightColumn color alpha />. */
function lightColumn(color: string, alpha: number) {
  glow(color, alpha * 0.5);
  glow(color, Math.min(1, alpha * 1.6));
}
/** Same materials as <Bars color /> (the shield bar is always blue). */
function bars(color: string) {
  glow(color);
  glow('#3D8BFF');
}

/** Every hex color literal in fx/director.ts (bursts can take any of them). */
const FX_COLORS = [
  '#36E2F4', '#3A3F4A', '#3D8BFF', '#3EE08F', '#4CC26A', '#59606E', '#5B2A86', '#5E4C3A', '#6B4A2E',
  '#7FB2FF', '#7FE7FF', '#8A7258', '#8DA2BD', '#9BE15D', '#9BE36B', '#B04BFF', '#B5651D', '#B98CFF',
  '#C23BFF', '#C58BFF', '#C9CED8', '#D070FF', '#FF3B3B', '#FF3DA6', '#FF4D5E', '#FF5A3C', '#FF5A5F',
  '#FF7A2F', '#FF9A3C', '#FFB524', '#FFD36B', '#FFD45C', '#FFE08A', '#FFE14D', '#FFFFFF',
];

/** fx/director.ts tracer colors: PLAYER/BOT/BOSS tracers, zap, acid, vanguard, throws, boss grenade. */
const TRACER_COLORS = ['#FFE08A', '#FF3B3B', '#D070FF', '#7FE7FF', '#9BE15D', '#FF3DA6', '#FF7A2F', '#9BE36B', '#FF9A3C'];

let done = false;

/** Call once at module load of the raid scene. `crewColors` are the free-for-all name-tag colors. */
export function prewarmMaterials(crewColors: readonly string[]) {
  if (done) return;
  done = true;
  try {
    registerBatch(() => prewarmAll(crewColors));
  } catch {
    // Prewarming is an optimization; the lazy path still covers everything.
  }
}

function prewarmAll(crewColors: readonly string[]) {
  {
    const uniq = (xs: readonly string[]) => [...new Set(xs)];
    const rarity = uniq(Object.values(RARITY_INFO).map((r) => r.color));
    const teams = uniq(Object.values(TEAM_INFO).map((t) => t.color));
    const bossIds = Object.keys(BOSS_INFO) as BossId[];
    const botKinds = Object.keys(BOT_INFO) as BotKind[];
    const bossColors = uniq([...bossIds.map((id) => BOSS_INTRO[id]?.color ?? BOSS_INFO[id].color), '#FF3DA6']);
    const phase = uniq(bossIds.flatMap((id) => PHASE_COLORS[id]));
    const powerUps = uniq(Object.values(POWERUP_STYLE).map((s) => s.color));
    const emerge = uniq([...botKinds, ...bossIds, 'cache' as EmergeKind].map((k) => EMERGE_COLOR(k)));
    // Player / trap colors: free-for-all crews or team colors (RaidARScene crewColorOf, tags, traps).
    const crews = uniq([...crewColors, T.ember, T.tide, T.edge, ...teams]);
    const tagAccents = uniq([...crews, '#FF4D5E']);

    // Fixed-color literals used directly in the models.
    decal('crack', '#2A0E22', 0.9);
    decal('crack', '#2A1A10', 0.95);
    decal('crack', '#2A1E14', 0.8);
    decal('crack', '#3A2416', 0.9);
    decal('crack', '#3A2416', 0.95);
    decal('crack', '#6B4A2E', 0.9);
    decal('rift', '#FF3DA6', 0.8, true);
    decal('rift', '#FF3DA6', 1, true);
    decal('telegraph', '#FFFFFF', 0.55, true);
    for (const [hex, a] of [
      ['#38E1FF', 0.9], ['#3D8BFF', 1], ['#3EE08F', 0.2], ['#4C8DFF', 0.28], ['#4CC26A', 0.25], ['#5B2A86', 0.25],
      ['#7FE7FF', 1], ['#7FE7FF', 0.8], ['#98A2B8', 0.12], ['#98A2B8', 0.22], ['#9BE15D', 0.9], ['#B04BFF', 1],
      ['#B98CFF', 0.12], ['#BFF8FF', 1], ['#C8FFE4', 1], ['#E8E84A', 0.35], ['#FF2E2E', 1], ['#FF3B3B', 1],
      ['#FF3DA6', 0.12], ['#FF3DA6', 0.3], ['#FF4D5E', 1], ['#FF7A2F', 1], ['#FFB524', 0.25], ['#FFB524', 0.32],
      ['#FFB524', 0.8], ['#FFE14D', 1], ['#FFE14D', 0.3], ['#FFFFFF', 0.85], ['#FFFFFF', 0.95],
    ] as const) {
      glow(hex, a);
    }
    holo('#36E2F4', 0.22);
    holo('#36E2F4', 0.35);
    holo('#36E2F4', 0.95);
    holo('#3EE08F', 0.95);
    holo('#7FE7FF', 1); // shock mat firing
    holo('#7FE7FF', 0.5); // shock mat idle
    paint('#2A2E36');
    paint('#2A3440');
    ring('#7FE7FF', 0.9);
    ring('#FFE14D', 0.9);
    shadow('#1A0B2E', 0.25);
    shadow('#1A0B2E', 0.4);
    shadow('#1A0B2E', 0.65);
    skin('chitin', '#B0A0C0', 0.8);
    skin('metal', '#B8B2A8', 0.5);
    skin('metal', '#FFC94A', 0.9);
    lightColumn('#FFFFFF', 0.25); // boss intro
    lightColumn('#7FE7FF', 0.5); // leech
    lightColumn('#FFFFFF', 0.35); // core
    groundRing('#9BE15D', 0.35, true);
    groundRing('#FF3DA6', 0.8, true);
    groundRing('#36E2F4', 0.8, false);
    groundRing('#8A5A2E', 0.6, false);
    groundRing('#FFB524', 0.9, true);
    groundRing('#3EE08F', 0.8, true);
    groundRing('#FFE14D', 0.5, true);
    bars('#FF4D5E');
    bars('#FF3DA6');

    // Bots: body / accent / eyes per kind.
    for (const k of botKinds) {
      const c = BOT_INFO[k].color;
      bodyMat(k, c);
      accentMat(k, c);
      glow(eyeColor(k));
    }

    // Bosses: phase glows, rings, bars.
    for (const c of phase) {
      glow(c);
      ring(c, 0.95);
      groundRing(c, 0.9, true);
      groundRing(c, 0.7, true);
    }
    for (const c of bossColors) {
      groundRing(c, 0.9, true);
      bars(c);
      // Telegraph discs / lines in the boss color.
      groundRing(c, 0.95, false);
      glow(c, 0.4);
      // Boss beam.
      glow(c, 0.5);
      glow(c, 0.18);
    }

    // Chests and the weapon accent (rarity).
    for (const c of rarity) {
      glow(c);
      skin('metal', c, 0.5);
      skin('wood', c, 0.5);
      groundRing(c, 0.6, true);
      groundRing(c, 0.7, true);
      lightColumn(c, 0.3);
    }

    // Power-ups.
    for (const c of powerUps) {
      groundRing(c, 0.9, true);
      lightColumn(c, 0.22);
      holo(c, 0.95);
      glow(c);
    }

    // Emergences.
    for (const c of emerge) {
      decal('rift', c, 1, true);
      glow(c, 0.12);
      lightColumn(c, 0.45);
      groundRing(c, 0.95, true);
      decal('crack', c, 0.6, true);
      groundRing(c, 0.8, true);
    }

    // Camps (team colors).
    for (const c of teams) {
      skin('metal', c, 0.5);
      lightColumn(c, 0.4);
      groundRing(c, 0.6, true);
    }
    // Relay HP colors.
    for (const c of ['#3EE08F', '#FFB524', '#FF4D5E']) {
      groundRing(c, 0.9, true);
      bars(c);
    }

    // Holo-tags.
    for (const c of tagAccents) {
      glow(c);
      groundRing(c, 0.85, false);
      groundRing(c, 0.85 * 0.4, false);
      lightColumn(c, 0.28);
      lightColumn(c, 0.2);
    }
    groundRing('#FFB524', 0.85, true);
    bars('#FFB524');
    bars('#3EE08F');

    // Traps (crew / team colored).
    for (const c of uniq([...crews, '#FFB524'])) {
      groundRing(c, 0.85, false);
      groundRing(c, 0.55, false);
      skin('metal', c, 0.6);
      holo(c, 0.6);
      bars(c);
    }

    // Zone walls.
    for (const c of ['#C23BFF', '#FF3DA6']) {
      glow(c, 0.9);
      glow(c, 0.3);
    }

    // Projectiles from the effects director (player / bot / boss / acid / zap / team / trap tracers).
    for (const c of uniq([...TRACER_COLORS, ...teams, ...crews, '#FFB524'])) {
      glow(c);
      glow(c, 0.45);
    }
    // Burst flashes: any effect color.
    for (const c of uniq([...FX_COLORS, ...teams, ...rarity, ...powerUps, ...bossColors, ...crews])) glow(c, 0.8);
    // Arcs (zap staff, shock traps, Dead Signal arcs).
    for (const c of ['#7FE7FF', '#C58BFF']) {
      glow(c);
      glow(c, 0.35);
    }
  }
}
