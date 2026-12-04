import { AudioLines, BookOpen, CircleCheck, ChevronRight, ShieldCheck } from "lucide-react";
import { FilterControls } from "@/features/filter";
import {
  RailControl,
  MechPanel,
  SegmentEditor,
  PlannerPanel,
} from "@/features/mechanism";
import { Readout } from "@/features/clues";
import { Archive, RoomMap, rooms } from "@/features/progress";
import { useGame } from "./useGame";
import { Stage } from "./Stage";

export function App() {
  const s = useGame();
  const next = rooms[rooms.findIndex((room) => room.id === s.room.id) + 1];
  const lock = s.run.lock;
  return (
    <>
      <header className="topbar">
        <div className="identity">
          <span className="mark">
            <AudioLines size={25} />
          </span>
          <div>
            <h1>条纹档案</h1>
            <p>FRINGE ARCHIVE · 双段滑轨</p>
          </div>
        </div>
        <span className="save-state">
          <CircleCheck size={15} />{" "}
          {s.saved ? "本地进度已保存（含载荷与背隙轨迹）" : "本地进度保存失败"}
        </span>
      </header>
      <main className="layout">
        <aside className="left-rail">
          <RoomMap game={s.game} onSelect={s.select} />
          <Archive findings={s.game.findings} />
        </aside>
        <section className="work">
          <header className="room-title">
            <div>
              <p>
                档案室 <ChevronRight size={12} /> {s.room.code}
              </p>
              <h2>{s.room.name}</h2>
            </div>
            <span className="material">
              <BookOpen size={15} /> {s.room.material}
            </span>
          </header>
          <Stage
            key={s.room.id}
            room={s.room}
            run={s.run}
            mode={s.mode}
            zoom={s.zoom}
            ready={s.reading.ready}
            onZoom={s.setZoom}
            onPose={s.pose}
            onScan={s.onScan}
          />
          <footer className="stage-footer">
            <span>
              <i className={s.reading.ready ? "ready-dot" : ""} />
              {s.reading.ready
                ? "印记可辨识（锁挡有效）"
                : lock?.pass
                  ? "锁挡通过，继续校合滤片"
                  : "未锁挡或滤片待校合"}
            </span>
            {s.collected && next && (
              <button className="next" onClick={() => s.select(next.id)}>
                进入{next.name}
                <ChevronRight size={16} />
              </button>
            )}
            {s.game.findings.length === 3 && (
              <strong>全部档案室已解锁</strong>
            )}
          </footer>
          <MechPanel
            mech={s.mech}
            locked={s.run.lock?.pass === true}
            onCommand={s.command}
            onCommandBoth={s.commandBothHandles}
            onReleaseTension={s.doReleaseTension}
            onLock={s.doLock}
          />
          {lock && (
            <section
              className={`lock-report ${lock.pass ? "pass" : "fail"}`}
              aria-label="锁挡验证结果"
            >
              <header>
                <ShieldCheck size={16} />
                <strong>
                  锁挡验证{lock.pass ? "通过" : "未通过"} · 实物位置与受力
                </strong>
              </header>
              <ul>
                {lock.checks.map((check) => (
                  <li key={check.key} className={check.pass ? "ok" : "bad"}>
                    <span>{check.pass ? "✓" : "✕"}</span>
                    <div>
                      <strong>{check.label}</strong>
                      <small>{check.detail}</small>
                    </div>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </section>
        <aside className="instrument" aria-label="操作面板">
          <RailControl mech={s.mech} requiredRail={s.room.requiredRail} />
          <PlannerPanel
            plan={s.plan}
            running={s.running}
            onPlan={s.doPlan}
            onExecute={s.executePlan}
          />
          <SegmentEditor mech={s.mech} onChange={s.changeSegment} />
          <FilterControls pose={s.run.pose} onPose={s.pose} onReset={s.resetRoom} />
          <Readout
            room={s.room}
            hints={s.run.hints}
            ready={s.reading.ready}
            collected={s.collected}
            quality={s.reading.quality}
            onHint={s.hint}
            onScan={() => s.onScan()}
          />
        </aside>
      </main>
      {s.toast && (
        <div className="toast" role="status">
          {s.toast}
        </div>
      )}
    </>
  );
}
