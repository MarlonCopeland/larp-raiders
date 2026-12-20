/**
 * Converting raw AR observations (Viro plane anchors, detector hits) into the
 * room frame. Pure: the AR scene stores raw AR-space data and converts with the
 * latest RoomFrame, so a later re-alignment re-maps everything.
 */
import { RoomFrame, Vec3, arToRoom, localToWorld } from './frame';
import type { ObjectDetection, PlaneObservation } from './types';

/** The subset of ViroAnchor (Types/ViroEvents.d.ts) a plane observation needs. */
export type RawPlaneAnchor = {
  anchorId: string;
  type?: string;
  position: Vec3;
  rotation: Vec3;
  /** Offset of the plane centre in anchor-local space. */
  center?: Vec3;
  /** Extent along local X. */
  width?: number;
  /** Extent along local Z. */
  height?: number;
  alignment?: string;
  classification?: string;
};

export type RawDetection = { label: string; confidence: number; world: Vec3; at: number };

/** A plane anchor (AR space) → room-frame observation, or null if it isn't a usable plane. */
export function planeToRoom(frame: RoomFrame, a: RawPlaneAnchor): PlaneObservation | null {
  if (a.type && a.type !== 'plane') return null;
  const w = a.width ?? 0;
  const h = a.height ?? 0;
  if (!(w > 0.05 && h > 0.05)) return null;
  const c = a.center ?? [0, 0, 0];
  const vertical = a.alignment === 'Vertical';
  const local: Vec3[] = [
    [c[0] - w / 2, c[1], c[2] - h / 2],
    [c[0] + w / 2, c[1], c[2] - h / 2],
    [c[0] + w / 2, c[1], c[2] + h / 2],
    [c[0] - w / 2, c[1], c[2] + h / 2],
  ];
  const corners = local.map((l) => arToRoom(frame, localToWorld(a.position, a.rotation, l)));
  const center = arToRoom(frame, localToWorld(a.position, a.rotation, c));
  return {
    id: a.anchorId,
    alignment: vertical ? 'vertical' : 'horizontal',
    classification: a.classification && a.classification !== 'None' ? a.classification : undefined,
    center,
    corners,
    area: w * h,
  };
}

export function detectionToRoom(frame: RoomFrame, d: RawDetection): ObjectDetection {
  return { label: d.label, confidence: d.confidence, pos: arToRoom(frame, d.world), at: d.at };
}
