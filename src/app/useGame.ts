import { useEffect, useRef, useState } from "react";
import type {
  LayerMode,
  LockReport,
  MechEvent,
  MechState,
  Point,
  Pose,
  SegmentSpec,
} from "@/shared/types";
import {
  currentRun,
  getRoom,
  hasFinding,
  isOpen,
  loadGame,
  saveGame,
  updateRun,
  collect,
  freshRun,
} from "@/features/progress";
import { inspect, scan } from "@/features/clues";
import {
  commandBoth,
  commandHandle,
  commandPlannedMove,
  engageLock,
  planMoves,
  releaseTension,
  stepMech,
  updateSegment,
  clampSpec,
  type Plan,
} from "@/features/mechanism";

export function useGame() {
  const [game, setGame] = useState(loadGame);
  const [mode, setMode] = useState<LayerMode>("combined");
  const [zoom, setZoom] = useState(1);
  const [saved, setSaved] = useState(true);
  const [plan, setPlan] = useState<Plan | null>(null);
  const [running, setRunning] = useState(false);
  const [mechTick, setMechTick] = useState(0);
  const [toast, setToast] = useState<string | null>(null);

  const room = getRoom(game.active);
  const run = currentRun(game);
  const mechRef = useRef<MechState>(run.mech);
  const trailRef = useRef<MechEvent[]>(run.trail);
  const lockRef = useRef<LockReport | null>(run.lock);
  const rafRef = useRef<number | null>(null);
  const busyRef = useRef(false);
  const cancelPlanRef = useRef(false);
  // mechTick 作为机械状态的渲染订阅信号：ref 每帧变化时强制重读
  void mechTick;
  const reading = inspect(room, run, mode);
  const collected = hasFinding(game, room.id);

  // 切房间时把 ref 同步到该房间留下的载荷
  useEffect(() => {
    const current = currentRun(game);
    mechRef.current = current.mech;
    trailRef.current = current.trail;
    lockRef.current = current.lock;
    setPlan(null);
    setMechTick((tick) => tick + 1);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [game.active]);

  // 自动保存（机械高频帧不写 localStorage，只在落定/动作结束时写）
  useEffect(() => {
    setSaved(saveGame(game));
  }, [game]);

  function persistMech(extra?: Partial<ReturnType<typeof currentRun>>) {
    setGame((prev) =>
      updateRun(prev, {
        mech: mechRef.current,
        trail: trailRef.current,
        lock: lockRef.current,
        ...extra,
      }),
    );
  }

  function showToast(message: string) {
    setToast(message);
    window.setTimeout(() => setToast(null), 4200);
  }

  /** 把手命令：设定目标后由 RAF 循环推进仿真，直到稳定；驱动中可改目标 */
  function drive(next: MechState) {
    mechRef.current = next;
    if (busyRef.current) return; // 循环已在跑，新目标会被下一帧拾取
    busyRef.current = true;
    setRunning(true);
    let last = performance.now();
    let stableFrames = 0;
    const frame = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      const subSteps = Math.max(1, Math.round(dt / (1 / 120)));
      let settled = false;
      let frameEvents: MechEvent[] = [];
      for (let i = 0; i < subSteps; i++) {
        const result = stepMech(mechRef.current);
        mechRef.current = result.state;
        frameEvents = result.events;
        if (result.settled) settled = true;
      }
      trailRef.current = [...trailRef.current, ...frameEvents].slice(-200);
      setMechTick((tick) => tick + 1);
      const atTarget =
        Math.abs(mechRef.current.handles[0] - mechRef.current.targets[0]) <=
          0.8 &&
        Math.abs(mechRef.current.handles[1] - mechRef.current.targets[1]) <=
          0.8;
      if (settled && atTarget) stableFrames += 1;
      else stableFrames = 0;
      if (stableFrames >= 26) {
        busyRef.current = false;
        setRunning(false);
        rafRef.current = null;
        persistMech();
        return;
      }
      rafRef.current = requestAnimationFrame(frame);
    };
    rafRef.current = requestAnimationFrame(frame);
  }

  useEffect(
    () => () => {
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    },
    [],
  );

  const command = (segment: 0 | 1, detent: number, fast: boolean) => {
    drive(commandHandle(mechRef.current, segment, detent, fast));
  };
  const commandBothHandles = (detent: number, fast: boolean) => {
    drive(commandBoth(mechRef.current, detent, fast));
  };

  const changeSegment = (segment: 0 | 1, patch: Partial<SegmentSpec>) => {
    const spec = clampSpec({ ...mechRef.current.segments[segment], ...patch });
    mechRef.current = updateSegment(mechRef.current, segment, spec);
    persistMech();
    setMechTick((tick) => tick + 1);
  };

  const doPlan = () => {
    setPlan(planMoves(mechRef.current, room.requiredRail));
  };

  const executePlan = async () => {
    if (!plan || plan.moves.length === 0 || busyRef.current) return;
    busyRef.current = true;
    cancelPlanRef.current = false;
    setRunning(true);
    for (const move of plan.moves) {
      if (cancelPlanRef.current) break;
      mechRef.current = commandPlannedMove(
        mechRef.current,
        move.handle,
        move.toDetent,
        false,
      );
      // 顺序执行：每步仿真到稳定再走下一步
      await new Promise<void>((resolve) => {
        let stable = 0;
        const tick = () => {
          if (cancelPlanRef.current) {
            resolve();
            return;
          }
          const result = stepMech(mechRef.current);
          mechRef.current = result.state;
          trailRef.current = [...trailRef.current, ...result.events].slice(-200);
          setMechTick((value) => value + 1);
          if (result.settled) stable += 1;
          else stable = 0;
          if (stable >= 26) resolve();
          else requestAnimationFrame(tick);
        };
        requestAnimationFrame(tick);
      });
    }
    busyRef.current = false;
    setRunning(false);
    persistMech();
    if (!cancelPlanRef.current) {
      showToast("短操作执行完毕，请做锁挡验证确认实物位置与受力。");
    }
  };

  const doLock = () => {
    const { state, report, event } = engageLock(mechRef.current, room.requiredRail);
    mechRef.current = state;
    lockRef.current = report;
    trailRef.current = [...trailRef.current, event].slice(-200);
    persistMech();
    showToast(
      report.pass
        ? "锁挡通过：定位销入槽销住底板，实物位置与受力同时稳定。"
        : "锁挡未通过：" +
            report.checks
              .filter((check) => !check.pass)
              .map((check) => check.label)
              .join("、"),
    );
  };

  const doReleaseTension = () => {
    const { state, event } = releaseTension(mechRef.current);
    mechRef.current = state;
    lockRef.current = null;
    trailRef.current = [...trailRef.current, event].slice(-200);
    persistMech();
    // 让底板在无张力状态下滑行落定
    drive({ ...mechRef.current });
    showToast(
      "张力已松开：若已读符号离开，采证仍以按下瞬间的实际读数为准；轨迹记录了哪段齿隙吃合。",
    );
  };

  const select = (id: string) => {
    if (!isOpen(game, id)) return;
    cancelPlanRef.current = true;
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    busyRef.current = false;
    setRunning(false);
    setGame((prev) => ({ ...prev, active: id }));
    setMode("combined");
    setZoom(1);
    setPlan(null);
  };

  const pose = (value: Pose) =>
    setGame((prev) => updateRun(prev, { pose: value }));

  const onScan = (point?: Point) =>
    setGame((prev) => {
      const finding = scan(getRoom(prev.active), currentRun(prev), mode, point);
      if (!finding) return prev;
      showToast(
        `采证以实际读数为准：底板 ${finding.reading.plate.toFixed(
          1,
        )} 格，吃齿 ${finding.reading.contacts
          .map((kind) => (kind === "free" ? "脱开" : kind === "push" ? "正齿" : "反齿"))
          .join("/")}；背隙轨迹已归档。`,
      );
      return collect(prev, finding);
    });

  const resetRoom = () => {
    const fresh = freshRun(game.active);
    mechRef.current = fresh.mech;
    trailRef.current = fresh.trail;
    lockRef.current = fresh.lock;
    setPlan(null);
    setGame((prev) =>
      updateRun(prev, {
        pose: fresh.pose,
        mech: fresh.mech,
        trail: fresh.trail,
        lock: fresh.lock,
      }),
    );
  };

  return {
    game,
    mode,
    setMode,
    zoom,
    setZoom,
    saved,
    room,
    run,
    mech: mechRef.current,
    mechTick,
    reading,
    collected,
    plan,
    running,
    toast,
    select,
    pose,
    onScan,
    command,
    commandBothHandles,
    changeSegment,
    doPlan,
    executePlan,
    doLock,
    doReleaseTension,
    resetRoom,
    hint: () =>
      setGame((prev) =>
        updateRun(prev, {
          hints: Math.min(3, currentRun(prev).hints + 1),
        }),
      ),
  };
}
