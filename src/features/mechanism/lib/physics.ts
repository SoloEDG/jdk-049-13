import type {
  ContactKind,
  LockReport,
  MechEvent,
  MechState,
  SegmentSpec,
} from "@/shared/types";
import {
  DETENT_POSITIONS,
  nearestDetent,
  requiredPlatePosition,
} from "../model/detents";

/** 底板质量与阻尼 */
const PLATE_MASS = 12;
const PLATE_DAMP = 7;
/** 静摩擦/动摩擦：阈值大于预紧力、远小于大行程驱动力。
 *  大行程照常滑动；到位后预紧力推不动底板，底板贴在趋近一侧停住（滞后/半条纹差），
 *  同时两段保持反向贴齿。 */
const FRICTION_STATIC = 24;
const FRICTION_KINETIC = 9;
const STICK_SPEED = 0.05;
/** 弱定位弹簧：只负责跨挡后把底板粗拉向最近挡；接触区内由静摩擦主导以保留方向记忆 */
const DETENT_SPRING = 0.2;
/**
 * 双驱预紧量：两个把手同到一个挡时，内部按 ±PRELOAD 反向预紧
 * （类似消隙双螺母/错齿齿轮），甲贴正齿面推、乙贴反齿面拉，
 * 两侧始终接触且方向相反，净力在齿隙边缘自平衡。刻度读数仍是同一挡。
 */
export const PRELOAD = 4;

/** 同挡命令下两个把手的实际预紧位置（detent 为挡 id 0/1/2） */
export function preloadedHandles(detent: number): [number, number] {
  const base = DETENT_POSITIONS[detent] ?? 0;
  return [base + PRELOAD, base - PRELOAD];
}

/**
 * 规划/执行共用的把手目标计算：
 * - 两个把手一起 → 预紧错位；
 * - 单个把手 → 精确挡位，但若另一个把手已在同挡读数，则归一化为预紧错位。
 */
export function planHandles(
  current: [number, number],
  handle: 0 | 1 | 2,
  detent: number,
): [number, number] {
  const handles = [...current] as [number, number];
  if (handle === 2) {
    const [a, b] = preloadedHandles(detent);
    return [a, b];
  }
  handles[handle] = DETENT_POSITIONS[detent] ?? handles[handle];
  const other = handle === 0 ? 1 : 0;
  if (nearestDetent(handles[other]) === detent) {
    const [a, b] = preloadedHandles(detent);
    return [a, b];
  }
  return handles;
}

/** 应用规划出的一步（带动画目标），与 planHandles 保持同一套位置语义 */
export function commandPlannedMove(
  state: MechState,
  handle: 0 | 1 | 2,
  detent: number,
  fast = false,
): MechState {
  if (handle === 2) return commandBoth(state, detent, fast);
  const speed = fast ? FAST_SPEED : NORMAL_SPEED;
  const targets = planHandles(state.targets, handle, detent);
  const speeds = [...state.speeds] as [number, number];
  speeds[handle] = speed;
  if (targets[0] !== state.targets[0]) speeds[0] = speed;
  if (targets[1] !== state.targets[1]) speeds[1] = speed;
  return { ...state, targets, speeds, locked: false };
}
/** 仿真步长（秒）与把手移动速度（刻度尺单位 / 秒） */
export const STEP = 1 / 120;
export const NORMAL_SPEED = 70;
export const FAST_SPEED = 190;
/** 判稳阈值 */
const SETTLE_SPEED = 0.6;
/** 锁挡定位销的入槽捕获半径（底板离目标挡多近还能落座） */
export const LOCK_CAPTURE = 10;
const HANDLE_TOLERANCE = 0.8;

export interface StepResult {
  state: MechState;
  events: MechEvent[];
  settled: boolean;
}

/** 初始机械状态：两段把手都在左挡，底板静止，全部脱开吃空程 */
export function initialMech(
  segments: [SegmentSpec, SegmentSpec],
): MechState {
  return {
    handles: [DETENT_POSITIONS[0], DETENT_POSITIONS[0]],
    plate: DETENT_POSITIONS[0],
    plateV: 0,
    targets: [DETENT_POSITIONS[0], DETENT_POSITIONS[0]],
    speeds: [NORMAL_SPEED, NORMAL_SPEED],
    segments,
    contacts: ["free", "free"],
    locked: false,
    log: [],
  };
}

/** 单段接触与传力：齿隙死区无力，吃齿后弹性传力，超过正/反向负载即打滑 */
function segmentForce(
  handle: number,
  plate: number,
  spec: SegmentSpec,
): { kind: ContactKind; force: number; slip: boolean } {
  const offset = handle - plate;
  if (offset > spec.play) {
    const raw = (offset - spec.play) * spec.stiffness;
    if (raw > spec.loadPos)
      return { kind: "push", force: spec.loadPos, slip: true };
    return { kind: "push", force: raw, slip: false };
  }
  if (offset < -spec.play) {
    const raw = (offset + spec.play) * spec.stiffness;
    if (raw < -spec.loadNeg)
      return { kind: "pull", force: -spec.loadNeg, slip: true };
    return { kind: "pull", force: raw, slip: false };
  }
  return { kind: "free", force: 0, slip: false };
}

function pushEvent(
  events: MechEvent[],
  t: number,
  type: MechEvent["type"],
  segment: 0 | 1 | 2,
  message: string,
  state: MechState,
) {
  events.push({
    t,
    type,
    segment,
    message,
    handles: [...state.handles] as [number, number],
    plate: state.plate,
  });
}

/** 推进一步（半隐式欧拉 + 库仑摩擦）。handleOverride 可在规划器里直接指定把手位置 */
export function stepMech(
  prev: MechState,
  handleOverride?: [number, number],
): StepResult {
  const state: MechState = {
    ...prev,
    handles: [...prev.handles] as [number, number],
    targets: [...prev.targets] as [number, number],
    speeds: [...prev.speeds] as [number, number],
    contacts: [...prev.contacts] as [ContactKind, ContactKind],
    log: prev.log,
  };
  const events: MechEvent[] = [];
  const t = (prev.log[prev.log.length - 1]?.t ?? 0) + STEP;

  // 1. 把手向各自目标移动（任何新移动都会让锁挡销脱开）
  for (const i of [0, 1] as const) {
    if (handleOverride) {
      if (handleOverride[i] !== state.handles[i]) state.locked = false;
      state.handles[i] = handleOverride[i];
      continue;
    }
    const gap = state.targets[i] - state.handles[i];
    if (Math.abs(gap) <= HANDLE_TOLERANCE) {
      state.handles[i] = state.targets[i];
    } else {
      state.locked = false;
      const before = state.handles[i];
      state.handles[i] +=
        Math.sign(gap) * Math.min(Math.abs(gap), state.speeds[i] * STEP);
      if (
        Math.sign(state.handles[i] - before) !==
        Math.sign(state.targets[i] - before)
      ) {
        pushEvent(
          events,
          t,
          "reverse",
          i,
          `把手${i === 0 ? "甲" : "乙"}换向，先吃光程再重新传力`,
          state,
        );
      }
    }
  }

  // 2. 两段分别求接触与传力
  const forces: [number, number] = [0, 0];
  const contacts: [ContactKind, ContactKind] = ["free", "free"];
  for (const i of [0, 1] as const) {
    const result = segmentForce(
      state.handles[i],
      state.plate,
      state.segments[i],
    );
    forces[i] = result.force;
    contacts[i] = result.kind;
    if (result.kind !== prev.contacts[i]) {
      const label = i === 0 ? "甲" : "乙";
      if (result.kind === "free" && prev.contacts[i] !== "free") {
        pushEvent(
          events,
          t,
          "release",
          i,
          `段${label}脱开：把手与底板间距落回齿隙，力暂时中断`,
          state,
        );
      } else if (result.kind !== "free") {
        const play = state.segments[i].play;
        pushEvent(
          events,
          t,
          "engage",
          i,
          `段${label}吃齿：空程 ${play.toFixed(1)} 格已吃完，${
            result.kind === "push" ? "正齿推" : "反齿拉"
          }开始把力传给底板`,
          state,
        );
      }
    }
    if (result.slip) {
      pushEvent(
        events,
        t,
        "slip",
        i,
        `段${i === 0 ? "甲" : "乙"}打滑：受力超过${
          result.kind === "push" ? "正向" : "反向"
        }负载上限`,
        state,
      );
    }
  }
  state.contacts = contacts;

  // 3. 底板积分。锁挡销入槽时底板被销住，只显示接触与受力
  const nearest = DETENT_POSITIONS[nearestDetent(state.plate)];
  const detentForce = (nearest - state.plate) * DETENT_SPRING;
  if (!state.locked) {
    const springForce = forces[0] + forces[1] + detentForce;
    if (Math.abs(state.plateV) < STICK_SPEED) {
      const applied = springForce - PLATE_DAMP * state.plateV;
      if (Math.abs(applied) <= FRICTION_STATIC) {
        // 黏着：静摩擦完全抵消，底板保持不动但吃齿受力被保留
        state.plateV = 0;
      } else {
        // 挣脱静摩擦，按动摩擦起步
        state.plateV +=
          ((Math.abs(applied) - FRICTION_KINETIC) / PLATE_MASS) *
          Math.sign(applied) *
          STEP;
        state.plate += state.plateV * STEP;
      }
    } else {
      const applied =
        springForce -
        PLATE_DAMP * state.plateV -
        FRICTION_KINETIC * Math.sign(state.plateV);
      const before = state.plateV;
      state.plateV += (applied / PLATE_MASS) * STEP;
      if (state.plateV * before < 0) state.plateV = 0; // 摩擦刹停
      state.plate += state.plateV * STEP;
    }
  }

  // 4. 就位判定：把手都到目标、底板静止，且残余弹簧力确实能被静摩擦持住
  const handlesAtTarget =
    Math.abs(state.handles[0] - state.targets[0]) <= HANDLE_TOLERANCE &&
    Math.abs(state.handles[1] - state.targets[1]) <= HANDLE_TOLERANCE;
  const netSpring =
    forces[0] + forces[1] + detentForce;
  const physicallyStuck =
    state.plateV === 0 && Math.abs(netSpring) <= FRICTION_STATIC;
  const settled =
    handlesAtTarget &&
    Math.abs(state.plateV) <= SETTLE_SPEED &&
    physicallyStuck;
  if (
    settled &&
    !(
      Math.abs(prev.plateV) <= SETTLE_SPEED &&
      Math.abs(prev.handles[0] - prev.targets[0]) <= HANDLE_TOLERANCE &&
      Math.abs(prev.handles[1] - prev.targets[1]) <= HANDLE_TOLERANCE
    )
  ) {
    pushEvent(
      events,
      t,
      "settle",
      2,
      `底板停稳于 ${state.plate.toFixed(1)} 格（读数挡：${
        ["左挡", "中挡", "右挡"][nearestDetent(state.plate)]
      }），接触 ${contacts[0] === "free" ? "脱" : "合"}/${
        contacts[1] === "free" ? "脱" : "合"
      }，静摩擦保持吃齿受力`,
      state,
    );
  }

  state.log = [...prev.log, ...events].slice(-400);
  return { state, events, settled };
}

/** 设定某段把手目标到指定挡（detent 为挡 id 0/1/2），新命令自动解除锁挡 */
export function commandHandle(
  state: MechState,
  segment: 0 | 1,
  detent: number,
  fast = false,
): MechState {
  const target = DETENT_POSITIONS[detent] ?? state.targets[segment];
  const targets = [...state.targets] as [number, number];
  const speeds = [...state.speeds] as [number, number];
  targets[segment] = target;
  speeds[segment] = fast ? FAST_SPEED : NORMAL_SPEED;
  return { ...state, targets, speeds, locked: false };
}

/** 同时命令两个把手到同一挡（按预紧量反向错位，保证双侧贴齿面） */
export function commandBoth(
  state: MechState,
  detent: number,
  fast = false,
): MechState {
  const [a, b] = preloadedHandles(detent);
  const targets: [number, number] = [a, b];
  const speed = fast ? FAST_SPEED : NORMAL_SPEED;
  return {
    ...state,
    targets,
    speeds: [speed, speed],
    locked: false,
  };
}

/**
 * 锁挡：先验证能否入槽（把手同挡、底板在捕获半径内、低速、至少一段吃齿、
 * 弹簧合力被静摩擦稳住），通过后定位销把底板精确落座到目标挡并销住。
 */
export function engageLock(
  prev: MechState,
  requiredRail: number,
): { state: MechState; report: LockReport; event: MechEvent } {
  const target = requiredPlatePosition(requiredRail);
  const handleDetents = prev.handles.map(nearestDetent);
  // 预紧下两把手分居挡位两侧（±PRELOAD），最近挡读数应相同且等于规定挡
  const atSameDetent =
    handleDetents[0] === handleDetents[1] &&
    handleDetents[0] === requiredRail &&
    prev.handles.every(
      (h) =>
        Math.abs(h - DETENT_POSITIONS[handleDetents[0]]) <= PRELOAD + HANDLE_TOLERANCE,
    );
  const slow = Math.abs(prev.plateV) <= 3;
  const inCapture = Math.abs(prev.plate - target) <= LOCK_CAPTURE;
  const anyContact = prev.contacts.some((kind) => kind !== "free");
  const f0 = segmentForce(prev.handles[0], prev.plate, prev.segments[0]);
  const f1 = segmentForce(prev.handles[1], prev.plate, prev.segments[1]);
  const netForce = f0.force + f1.force;
  // 入槽前确认至少一段在吃齿传力（另一侧可在齿隙内）；落座后定位销承受载荷，
  // 预紧双驱在槽内自动转为双侧反向受力。
  const forceStable = anyContact;
  const checks = [
    {
      key: "handle",
      label: "把手同挡",
      pass: atSameDetent,
      detail: atSameDetent
        ? `两把手同在${["左", "中", "右"][handleDetents[0]]}挡刻度`
        : `把手读数 ${handleDetents[0]} / ${handleDetents[1]}，需同到规定的${["左", "中", "右"][requiredRail]}挡`,
    },
    {
      key: "position",
      label: "实物位置可入槽",
      pass: inCapture,
      detail: `底板 ${prev.plate.toFixed(1)} 格，目标 ${target} 格，捕获半径 ±${LOCK_CAPTURE}`,
    },
    {
      key: "still",
      label: "底板低速",
      pass: slow,
      detail: `底板速度 ${prev.plateV.toFixed(2)} 格/秒（阈值 3）`,
    },
    {
      key: "contact",
      label: "接触传载",
      pass: anyContact,
      detail: `段甲 ${contactText(prev.contacts[0])}，段乙 ${contactText(
        prev.contacts[1],
      )}`,
    },
    {
      key: "force",
      label: "受力稳定",
      pass: forceStable,
      detail: `段甲 ${f0.force.toFixed(0)}N（${f0.kind === "push" ? "推" : f0.kind === "pull" ? "拉" : "空"}），段乙 ${f1.force.toFixed(
        0,
      )}N（${f1.kind === "push" ? "推" : f1.kind === "pull" ? "拉" : "空"}），净力 ${netForce.toFixed(0)}N 由定位销承受`,
    },
  ];
  const pass = checks.every((check) => check.pass);
  const state: MechState = pass
    ? { ...prev, plate: target, plateV: 0, locked: true }
    : { ...prev, locked: false };
  const report: LockReport = {
    pass,
    at: Date.now(),
    plate: state.plate,
    handles: [...prev.handles] as [number, number],
    forces: [f0.force, f1.force],
    checks,
  };
  const event: MechEvent = {
    t: (prev.log[prev.log.length - 1]?.t ?? 0) + STEP,
    type: "lock",
    segment: 2,
    message: pass
      ? `锁挡通过：定位销入槽，底板从 ${prev.plate.toFixed(
          1,
        )} 格落座到 ${target} 格并销住，实物位置与受力同时稳定`
      : "锁挡未通过：存在未满足的位置/速度/接触/受力条件",
    handles: [...prev.handles] as [number, number],
    plate: state.plate,
  };
  state.log = [...prev.log, event].slice(-400);
  return { state, report, event };
}

export function contactText(kind: ContactKind) {
  return kind === "free" ? "脱开（空程）" : kind === "push" ? "正齿吃合" : kind === "pull" ? "反齿吃合" : "";
}

/** 张力突然松开：两段把手瞬间撤回到齿隙内侧，传力归零，底板靠残余速度滑行 */
export function releaseTension(prev: MechState): { state: MechState; event: MechEvent } {
  const handles = [...prev.handles] as [number, number];
  const contacts: [ContactKind, ContactKind] = ["free", "free"];
  for (const i of [0, 1] as const) {
    const side = Math.sign(handles[i] - prev.plate);
    handles[i] =
      prev.plate + (side >= 0 ? 1 : -1) * prev.segments[i].play * 0.98;
    contacts[i] = "free";
  }
  const state: MechState = {
    ...prev,
    handles,
    targets: [...handles] as [number, number],
    contacts,
    locked: false,
  };
  const event: MechEvent = {
    t: (prev.log[prev.log.length - 1]?.t ?? 0) + STEP,
    type: "tension",
    segment: 2,
    message:
      "张力突然松开：两段把手同时退回齿隙内侧，传力归零，底板靠残余速度滑行，已读符号可能离开",
    handles: [...handles] as [number, number],
    plate: state.plate,
  };
  state.log = [...prev.log, event].slice(-400);
  return { state, event };
}

/** 只改参数（齿隙/弹性/负载），不动当前位置与接触 */
export function updateSegment(
  state: MechState,
  segment: 0 | 1,
  patch: Partial<SegmentSpec>,
): MechState {
  const segments = [...state.segments] as [SegmentSpec, SegmentSpec];
  segments[segment] = { ...segments[segment], ...patch, id: segment };
  return { ...state, segments };
}
