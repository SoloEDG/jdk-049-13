import { Settings2 } from "lucide-react";
import type { MechState, SegmentSpec } from "@/shared/types";
import { SEGMENT_LIMITS } from "../lib/segments";

interface Props {
  mech: MechState;
  onChange: (segment: 0 | 1, patch: Partial<SegmentSpec>) => void;
}

const fields = [
  { key: "play", label: "齿隙", unit: "格" },
  { key: "stiffness", label: "弹性", unit: "N/格" },
  { key: "loadPos", label: "正向负载", unit: "N" },
  { key: "loadNeg", label: "反向负载", unit: "N" },
] as const;

export function SegmentEditor({ mech, onChange }: Props) {
  return (
    <section className="control-section" aria-label="滑轨段参数">
      <div className="section-heading">
        <h2>
          <Settings2 size={17} /> 段参数
        </h2>
        <span>齿隙 · 弹性 · 正反向负载</span>
      </div>
      {([0, 1] as const).map((i) => (
        <div className="segment-card" key={i}>
          <header>
            <strong>{mech.segments[i].name}</strong>
            <span className={`dot ${mech.contacts[i]}`}>
              {mech.contacts[i] === "free"
                ? "空程"
                : mech.contacts[i] === "push"
                  ? "正齿"
                  : "反齿"}
            </span>
          </header>
          {fields.map(({ key, label, unit }) => {
            const limits = SEGMENT_LIMITS[key];
            const value = mech.segments[i][key];
            return (
              <label className="range-row compact" key={key}>
                <span>{label}</span>
                <input
                  type="range"
                  min={limits.min}
                  max={limits.max}
                  step={limits.step}
                  value={value}
                  aria-label={`${mech.segments[i].name}${label}`}
                  onChange={(event) =>
                    onChange(i, { [key]: Number(event.currentTarget.value) })
                  }
                />
                <output>
                  {value}
                  {unit}
                </output>
              </label>
            );
          })}
        </div>
      ))}
    </section>
  );
}
