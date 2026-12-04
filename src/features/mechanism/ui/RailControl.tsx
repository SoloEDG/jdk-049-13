import { MoveHorizontal } from "lucide-react";
import type { MechState } from "@/shared/types";
import { detents, nearestDetent } from "../model/detents";

/**
 * 普通滑轨视图：只看把手刻度的三挡。
 * 两个把手停在相同刻度时这里完全一样，但实际底板可能因趋近方向差半条纹——
 * 那个差异交给双段滑轨面板与观察台显示。
 */
export function RailControl({
  mech,
  requiredRail,
}: {
  mech: MechState;
  requiredRail: number;
}) {
  const handleA = nearestDetent(mech.handles[0]);
  const handleB = nearestDetent(mech.handles[1]);
  const same = handleA === handleB;
  return (
    <section className="control-section">
      <div className="section-heading">
        <h2>
          <MoveHorizontal size={17} /> 普通滑轨（把手刻度）
        </h2>
        <span>规定相位：{detents[requiredRail].label}</span>
      </div>
      <div className="segmented" role="group" aria-label="普通滑轨三挡读数">
        {detents.map((d) => {
          const pressedA = handleA === d.id;
          const pressedB = handleB === d.id;
          return (
            <div
              key={d.id}
              className={`seg-cell${pressedA || pressedB ? " on" : ""}`}
              aria-pressed={pressedA || pressedB}
            >
              <span>{d.label}</span>
              <small>
                {pressedA ? "甲" : "–"} / {pressedB ? "乙" : "–"}
              </small>
            </div>
          );
        })}
      </div>
      <p className="mech-hint">
        {same
          ? `两把手读数同为${detents[handleA].label}；实际底板位置 ${mech.plate.toFixed(
              1,
            )} 格，可能因上次从相反方向靠近而差半条纹。`
          : "两把手还没停到同一挡刻度。"}
      </p>
    </section>
  );
}
