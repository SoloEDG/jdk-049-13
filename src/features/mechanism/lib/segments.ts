import type { SegmentSpec } from "@/shared/types";

/** 两段滑轨的默认参数： deliberately 不对称，以便看见吃齿差异 */
export function defaultSegments(): [SegmentSpec, SegmentSpec] {
  return [
    {
      id: 0,
      name: "段甲",
      play: 3.2,
      stiffness: 6,
      loadPos: 260,
      loadNeg: 200,
    },
    {
      id: 1,
      name: "段乙",
      play: 2.4,
      stiffness: 8.5,
      loadPos: 300,
      loadNeg: 240,
    },
  ];
}

export const SEGMENT_LIMITS = {
  play: { min: 0, max: 8, step: 0.1 },
  stiffness: { min: 1, max: 16, step: 0.5 },
  loadPos: { min: 60, max: 420, step: 10 },
  loadNeg: { min: 60, max: 420, step: 10 },
} as const;

export function clampSpec(spec: SegmentSpec): SegmentSpec {
  return {
    ...spec,
    play: clamp(spec.play, SEGMENT_LIMITS.play.min, SEGMENT_LIMITS.play.max),
    stiffness: clamp(
      spec.stiffness,
      SEGMENT_LIMITS.stiffness.min,
      SEGMENT_LIMITS.stiffness.max,
    ),
    loadPos: clamp(
      spec.loadPos,
      SEGMENT_LIMITS.loadPos.min,
      SEGMENT_LIMITS.loadPos.max,
    ),
    loadNeg: clamp(
      spec.loadNeg,
      SEGMENT_LIMITS.loadNeg.min,
      SEGMENT_LIMITS.loadNeg.max,
    ),
  };
}

function clamp(value: number, min: number, max: number) {
  return Math.max(min, Math.min(max, value));
}
