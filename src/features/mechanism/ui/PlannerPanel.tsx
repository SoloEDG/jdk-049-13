import { Route, Play } from "lucide-react";
import type { Plan } from "../lib/planner";

interface Props {
  plan: Plan | null;
  running: boolean;
  onPlan: () => void;
  onExecute: () => void;
}

export function PlannerPanel({ plan, running, onPlan, onExecute }: Props) {
  return (
    <section className="control-section" aria-label="短操作规划">
      <div className="section-heading">
        <h2>
          <Route size={17} /> 进入规定相位
        </h2>
        <span>最短操作搜索</span>
      </div>
      <div className="scan-actions">
        <button type="button" className="scan-button secondary" onClick={onPlan}>
          <Route size={16} /> 搜索短操作
        </button>
        <button
          type="button"
          className="scan-button"
          onClick={onExecute}
          disabled={!plan || plan.moves.length === 0 || running}
        >
          <Play size={16} /> 执行
        </button>
      </div>
      {plan && (
        <div className="plan-box" role="status">
          <p className="plan-reason">{plan.reason}</p>
          {plan.moves.length > 0 && (
            <ol className="plan-steps">
              {plan.moves.map((move, index) => (
                <li key={index}>
                  <span className="step-no">{index + 1}</span>
                  <span>{move.label}</span>
                  <span className="step-residual">
                    停后偏差 {plan.residuals[index].toFixed(1)} 格
                  </span>
                </li>
              ))}
            </ol>
          )}
        </div>
      )}
    </section>
  );
}
