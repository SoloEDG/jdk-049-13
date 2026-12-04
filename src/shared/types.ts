export type Point = { x: number; y: number };
export type Pose = Point & { angle: number };
export type LayerMode = "combined" | "plate" | "filter";
export type SymbolName = "diamond" | "arrow" | "gate";

export interface Room {
  id: string;
  name: string;
  material: string;
  code: string;
  glyph: SymbolName;
  token: string;
  period: number;
  angle: number;
  target: Point;
  initial: Pose;
  requiredRail: number;
}

/** 一段滑轨的接触状态：脱开（吃空程）/ 正齿吃合 / 反齿吃合 */
export type ContactKind = "free" | "push" | "pull";

/** 单段滑轨参数：齿隙、弹性（刚度）、正/反向可传最大力 */
export interface SegmentSpec {
  id: 0 | 1;
  name: string;
  /** 半齿隙（刻度尺单位），把手与底板距离小于它时完全不吃齿 */
  play: number;
  /** 弹性，单位 力 / 刻度尺单位 */
  stiffness: number;
  /** 正向（向右推）最大可传力 */
  loadPos: number;
  /** 反向（向左拉）最大可传力 */
  loadNeg: number;
}

export type MechEventType =
  | "engage"
  | "release"
  | "slip"
  | "reverse"
  | "settle"
  | "lock"
  | "tension"
  | "note";

/** 背隙轨迹上的一个采样点/事件 */
export interface MechEvent {
  t: number;
  type: MechEventType;
  segment: 0 | 1 | 2;
  message: string;
  handles: [number, number];
  plate: number;
}

export interface MechSnapshot {
  plate: number;
  handles: [number, number];
  plateV: number;
  contacts: [ContactKind, ContactKind];
  forces: [number, number];
  locked: boolean;
}

/** 双段滑轨的持久状态（每个房间各留一份载荷） */
export interface MechState {
  handles: [number, number];
  plate: number;
  plateV: number;
  /** 把手当前移动目标与速度（动画驱动用） */
  targets: [number, number];
  speeds: [number, number];
  segments: [SegmentSpec, SegmentSpec];
  contacts: [ContactKind, ContactKind];
  locked: boolean;
  log: MechEvent[];
}

export interface LockCheck {
  key: string;
  label: string;
  pass: boolean;
  detail: string;
}

export interface LockReport {
  pass: boolean;
  at: number;
  plate: number;
  handles: [number, number];
  forces: [number, number];
  checks: LockCheck[];
}

export interface RoomRun {
  pose: Pose;
  /** 派生字段：两把手当前所在挡（普通滑轨三挡视图用），权威状态在 mech */
  rail: number;
  hints: number;
  mech: MechState;
  lock: LockReport | null;
  trail: MechEvent[];
}

export interface Finding {
  roomId: string;
  token: string;
  rail: number;
  pose: Pose;
  /** 采证瞬间的实际读数（防止张力松开后符号离开） */
  reading: {
    plate: number;
    handles: [number, number];
    contacts: [ContactKind, ContactKind];
    forces: [number, number];
    quality: number;
  };
  /** 完成采证时实际走过的背隙轨迹 */
  trail: MechEvent[];
}

export interface GameSave {
  version: 2;
  active: string;
  rooms: Record<string, RoomRun>;
  findings: Finding[];
}

export interface Viewport {
  width: number;
  height: number;
  scale: number;
  x: number;
  y: number;
}
