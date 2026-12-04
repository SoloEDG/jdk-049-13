import {
  ArrowLeft,
  ArrowRight,
  Lock,
  LockOpen,
  Zap,
} from "lucide-react";
import type { MechState } from "@/shared/types";
import { DETENT_POSITIONS, detents } from "../model/detents";
import { contactText } from "../lib/physics";

const PANEL_WIDTH = 560;
const PANEL_HEIGHT = 210;
const MARGIN = 46;
const RANGE_MIN = -24;
const RANGE_MAX = 264;
const ROW_HANDLE_A = 52;
const ROW_HANDLE_B = 96;
const ROW_PLATE = 148;

function xOf(position: number) {
  return (
    MARGIN +
    ((position - RANGE_MIN) / (RANGE_MAX - RANGE_MIN)) *
      (PANEL_WIDTH - MARGIN * 2)
  );
}

const contactColor = {
  free: "#8b947d",
  push: "#d9ee98",
  pull: "#e8c36a",
} as const;

interface Props {
  mech: MechState;
  locked: boolean;
  onCommand: (segment: 0 | 1, detent: number, fast: boolean) => void;
  onCommandBoth: (detent: number, fast: boolean) => void;
  onReleaseTension: () => void;
  onLock: () => void;
}

export function MechPanel({
  mech,
  locked,
  onCommand,
  onCommandBoth,
  onReleaseTension,
  onLock,
}: Props) {
  const plateX = xOf(mech.plate);
  const handleX = mech.handles.map(xOf);
  return (
    <section className="control-section mech-panel" aria-label="双段滑轨状态">
      <div className="section-heading">
        <h2>
          <Zap size={17} /> 双段滑轨
        </h2>
        <span>{locked ? "已锁挡" : "未锁挡"}</span>
      </div>

      <svg
        viewBox={`0 0 ${PANEL_WIDTH} ${PANEL_HEIGHT}`}
        className="mech-svg"
        role="img"
        aria-label="把手、实际底板与接触状态示意"
      >
        {/* 刻度尺与三挡 */}
        <line
          x1={MARGIN}
          x2={PANEL_WIDTH - MARGIN}
          y1={ROW_PLATE + 26}
          y2={ROW_PLATE + 26}
          stroke="#5c6756"
          strokeWidth={2}
        />
        {DETENT_POSITIONS.map((position, id) => (
          <g key={id}>
            <line
              x1={xOf(position)}
              x2={xOf(position)}
              y1={ROW_PLATE + 18}
              y2={ROW_PLATE + 34}
              stroke="#bcc8a4"
              strokeWidth={2}
            />
            <text
              x={xOf(position)}
              y={ROW_PLATE + 50}
              textAnchor="middle"
              fontSize={11}
              fill="#bcc8a4"
            >
              {detents[id].label}
            </text>
          </g>
        ))}

        {/* 段甲、段乙的轨道线与接触弹簧 */}
        {([0, 1] as const).map((i) => {
          const row = i === 0 ? ROW_HANDLE_A : ROW_HANDLE_B;
          const hx = handleX[i];
          const kind = mech.contacts[i];
          return (
            <g key={i}>
              <line
                x1={MARGIN}
                x2={PANEL_WIDTH - MARGIN}
                y1={row}
                y2={row}
                stroke="#3a463a"
                strokeWidth={6}
                strokeLinecap="round"
              />
              {/* 三挡可点挡钮：点击把该段把手切到对应挡，Shift=快拉 */}
              {DETENT_POSITIONS.map((position, detent) => (
                <circle
                  key={detent}
                  cx={xOf(position)}
                  cy={row}
                  r={7}
                  className="mech-detent"
                  fill={
                    Math.abs(mech.handles[i] - position) <= 6
                      ? i === 0
                        ? "#cfe0a6"
                        : "#a6c4d8"
                      : "#2c352c"
                  }
                  stroke="#6c7a64"
                  strokeWidth={1.2}
                  onClick={(event) =>
                    onCommand(i, detent, event.shiftKey)
                  }
                >
                  <title>
                    {`${i === 0 ? "甲" : "乙"}把手 → ${detents[detent].label}（Shift+点击为快速拉动）`}
                  </title>
                </circle>
              ))}
              {/* 把手到底板的传力连接 */}
              <line
                x1={hx}
                x2={plateX}
                y1={row}
                y2={ROW_PLATE}
                stroke={contactColor[kind]}
                strokeWidth={kind === "free" ? 1 : 3}
                strokeDasharray={kind === "free" ? "5 5" : undefined}
                opacity={kind === "free" ? 0.55 : 0.95}
              />
              {/* 齿隙区间（把手两侧各 play 格） */}
              <rect
                x={xOf(mech.handles[i] - mech.segments[i].play)}
                y={row - 11}
                width={xOf(mech.handles[i] + mech.segments[i].play) - xOf(mech.handles[i] - mech.segments[i].play)}
                height={22}
                rx={4}
                fill="none"
                stroke="#4f5c4c"
                strokeWidth={1.2}
                strokeDasharray="3 3"
              />
              {/* 把手（只读，用挡钮操作） */}
              <g transform={`translate(${hx}, ${row})`} className="mech-handle">
                <rect x={-9} y={-15} width={18} height={30} rx={4}
                  fill={i === 0 ? "#cfe0a6" : "#a6c4d8"}
                  stroke="#263527" strokeWidth={1.5} />
                <text x={0} y={4} textAnchor="middle" fontSize={11}
                  fill="#202a20" fontWeight={700}>
                  {i === 0 ? "甲" : "乙"}
                </text>
              </g>
              <text x={6} y={row - 18} fontSize={10.5} fill={contactColor[kind]}>
                {contactText(kind)}
              </text>
            </g>
          );
        })}

        {/* 底板 */}
        <g transform={`translate(${plateX}, ${ROW_PLATE})`}>
          <rect x={-26} y={-16} width={52} height={32} rx={5}
            fill="#e7ebd6" stroke="#263527" strokeWidth={2} />
          <text x={0} y={5} textAnchor="middle" fontSize={12} fontWeight={700}
            fill="#263527">
            底板
          </text>
          <text x={0} y={-22} textAnchor="middle" fontSize={10.5}
            fill="#cdd8b6">
            {mech.plate.toFixed(1)} 格
          </text>
        </g>
      </svg>

      <div className="mech-buttons">
        {detents.map((d) => (
          <div className="mech-btn-group" key={d.id}>
            <button
              type="button"
              className="mini"
              onClick={() => onCommandBoth(d.id, false)}
              title="两把手一同切到该挡"
            >
              {d.label}
            </button>
            <button
              type="button"
              className="mini icon"
              onClick={() => onCommandBoth(d.id, true)}
              title="快速拉动两把手到该挡"
              aria-label={`快速拉动到${d.label}`}
            >
              {d.id === 0 ? <ArrowLeft size={13} /> : <ArrowRight size={13} />}
            </button>
          </div>
        ))}
        <button type="button" className="mini warn" onClick={onReleaseTension}>
          松开张力
        </button>
        <button
          type="button"
          className={`mini lock ${locked ? "is-locked" : ""}`}
          onClick={onLock}
        >
          {locked ? <Lock size={13} /> : <LockOpen size={13} />}
          锁挡验证
        </button>
      </div>
      <p className="mech-hint">
        点轨道上的挡钮单独移动该段把手（Shift+挡钮 = 快速拉动，可见先压紧一处、另一处暂时脱开）；
        虚线框为该段齿隙范围，虚线连杆表示正在吃空程。下方按钮同时操作两段（带反向预紧）。
      </p>
    </section>
  );
}
