import {
  movementGuidance,
  StationMovement,
} from "../../api/src/station-movement";
export function StationMovementGuide({
  movement,
  phase,
  expired,
  completed,
}: {
  movement: StationMovement;
  phase: string;
  expired: boolean;
  completed: number;
}) {
  const guide = movementGuidance(movement, phase, expired);
  const terminal = ["FINISHED", "CANCELLED"].includes(phase);
  return (
    <section
      className={`station-section station-movement ${expired && !terminal ? "station-movement-locked" : ""}`}
      aria-label="Station movement guidance"
    >
      <div role="status" aria-live="polite" aria-atomic="true">
        <h2>{guide.heading}</h2>
        <p>{guide.detail}</p>
      </div>
      {!terminal && (
        <p className="muted">
          Visit {movement.currentVisit} of 6 · 10 minutes per station
        </p>
      )}
      <ol aria-label="Your station route">
        {movement.visits.map((v) => {
          const current = !terminal && v.visit === movement.currentVisit;
          const finalized = v.visit <= completed;
          return (
            <li
              key={v.visit}
              className={
                current
                  ? "movement-current"
                  : finalized
                    ? "movement-finalized"
                    : ""
              }
              aria-current={current ? "step" : undefined}
            >
              <span>Station {v.position}</span>
              <small>{v.kind === "ASSESSED" ? "Procedure" : "Question"}</small>
              <small>
                {finalized
                  ? "Finalized"
                  : current
                    ? expired
                      ? "Locked"
                      : "Current"
                    : "Upcoming"}
              </small>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
