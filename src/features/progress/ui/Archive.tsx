import { Bookmark, Check } from "lucide-react";
import type { Finding } from "@/shared/types";
import { getRoom, rooms } from "../model/rooms";

export function Archive({ findings }: { findings: Finding[] }) {
  return (
    <section className="archive" aria-label="线索档案">
      <div className="section-heading">
        <h2>
          <Bookmark size={16} /> 线索档案
        </h2>
        {findings.length === rooms.length && <span>已通关</span>}
      </div>
      {findings.length === 0 ? (
        <p>尚未收录印记</p>
      ) : (
        <ul>
          {findings.map((f) => (
            <li key={f.roomId} className="finding-item">
              <div className="finding-head">
                <Check size={14} />
                <strong>{f.token}</strong>
                <span>{getRoom(f.roomId).name}</span>
              </div>
              {f.reading && (
                <dl className="finding-reading">
                  <div>
                    <dt>实际底板</dt>
                    <dd>{f.reading.plate.toFixed(1)} 格</dd>
                  </div>
                  <div>
                    <dt>把手刻度</dt>
                    <dd>
                      {f.reading.handles
                        .map((h) => h.toFixed(0))
                        .join(" / ")}
                    </dd>
                  </div>
                  <div>
                    <dt>吃合</dt>
                    <dd>
                      {f.reading.contacts
                        .map((kind) =>
                          kind === "free"
                            ? "脱"
                            : kind === "push"
                              ? "正齿"
                              : "反齿",
                        )
                        .join(" / ")}
                    </dd>
                  </div>
                  <div>
                    <dt>校合度</dt>
                    <dd>{f.reading.quality}%</dd>
                  </div>
                </dl>
              )}
              {f.trail && f.trail.length > 0 && (
                <details className="finding-trail">
                  <summary>实际背隙轨迹（{f.trail.length} 条）</summary>
                  <ol>
                    {f.trail
                      .filter(
                        (event) =>
                          event.type !== "note" ||
                          f.trail.indexOf(event) < 12,
                      )
                      .slice(-10)
                      .map((event, index) => (
                        <li key={index}>
                          <span className="trail-t">
                            {event.t.toFixed(2)}s
                          </span>
                          {event.message}
                        </li>
                      ))}
                  </ol>
                </details>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
