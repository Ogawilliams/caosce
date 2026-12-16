export type StationVisit = {
  visit: number;
  position: number;
  kind: "ASSESSED" | "QUESTION";
};
export type StationMovement = { currentVisit: number; visits: StationVisit[] };
export function stationLabel(visit: StationVisit) {
  return `Station ${visit.position} · ${visit.kind === "ASSESSED" ? "Procedure" : "Question"}`;
}
/** No prompt, answer choices, answer key or candidate data belongs in this projection. */
export function movementProjection(
  rows: { position: number; snapshot: any }[],
  currentVisit: number,
): StationMovement {
  return {
    currentVisit,
    visits: [...rows]
      .sort((a, b) => a.position - b.position)
      .map((r) => ({
        visit: r.position,
        position: r.snapshot.actualPosition ?? r.position,
        kind: r.snapshot.stationType,
      })),
  };
}
export function movementGuidance(
  movement: StationMovement,
  phase: string,
  expired: boolean,
) {
  const current = movement.visits.find(
    (v) => v.visit === movement.currentVisit,
  );
  const next = movement.visits.find(
    (v) => v.visit === movement.currentVisit + 1,
  );
  if (phase === "FINISHED")
    return {
      heading: "Examination complete",
      detail:
        "All six stations are finalized on the server. Follow the invigilator's instructions.",
      next: null,
    };
  if (phase === "CANCELLED")
    return {
      heading: "Examination cancelled",
      detail: "Contact the invigilator. Do not continue to another station.",
      next: null,
    };
  if (!current)
    return {
      heading: "Confirm your station",
      detail:
        "Reconnect and ask the invigilator to confirm your current station.",
      next: null,
    };
  if (phase === "RUNNING" && expired)
    return {
      heading: `Station ${current.position} locked`,
      detail: next
        ? `Next scheduled station: ${stationLabel(next)}. This follows the last confirmed route; the live schedule may have advanced while disconnected. Follow the invigilator and reconnect for current status.`
        : "This was the final station. Wait for server confirmation and follow the invigilator's instructions. Do not return to an earlier station.",
      next: next ?? null,
    };
  return {
    heading: `${phase === "READY" ? "Start at" : "Current station:"} ${stationLabel(current)}`,
    detail: next
      ? `After this station: ${stationLabel(next)}. Move only when the ten-minute station time ends and follow the invigilator.`
      : "This is your final station. When its time ends, wait for completion confirmation.",
    next: next ?? null,
  };
}
