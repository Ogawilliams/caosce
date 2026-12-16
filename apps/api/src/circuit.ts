export const STATION_SECONDS = 600;
export const CIRCUIT_SECONDS = 3600;
export const STATION_COUNT = 6;
export const stationKind = (position: number) =>
  position % 2 ? "ASSESSED" : "QUESTION";
type CircuitStation = {
  position: number;
  station_type: string;
  duration_seconds: number;
  mcq?: unknown;
};
/** Drafts may be incomplete. This contract is mandatory before opening or delivery. */
export function circuitBlockers(stations: CircuitStation[]) {
  const errors: string[] = [];
  if (stations.length !== STATION_COUNT)
    errors.push(
      "CAOSCE requires exactly 6 active stations: 3 Procedure and 3 Question.",
    );
  for (let position = 1; position <= STATION_COUNT; position++) {
    const matches = stations.filter((s) => s.position === position);
    if (matches.length !== 1) {
      errors.push(`Station ${position} must occur exactly once.`);
      continue;
    }
    const s = matches[0];
    if (s.station_type !== stationKind(position))
      errors.push(
        `Station ${position} must be ${position % 2 ? "Procedure" : "Question"} (odd Procedure, even Question).`,
      );
    if (s.duration_seconds !== STATION_SECONDS)
      errors.push(
        `Station ${position} must last exactly 600 seconds (10 minutes).`,
      );
    if (position % 2 === 0 && !s.mcq)
      errors.push(
        `Question station ${position} requires an automatic-marking answer key.`,
      );
  }
  if (stations.some((s) => s.position < 1 || s.position > 6))
    errors.push(
      "Station positions must be 1 through 6; rest stations are not part of this circuit.",
    );
  return errors;
}

/** Position is visit order; actualPosition is the immutable physical station number. */
export function attemptCircuitBlockers(
  rows: { position: number; snapshot: any }[],
) {
  const ordered = [...rows].sort((a, b) => a.position - b.position);
  const errors = circuitBlockers(
    ordered.map((r) => ({
      position: r.snapshot.actualPosition ?? r.position,
      station_type: r.snapshot.stationType,
      duration_seconds: r.snapshot.durationSeconds,
      mcq: r.snapshot.mcq,
    })),
  );
  const first = ordered[0]?.snapshot.actualPosition ?? ordered[0]?.position;
  if (
    ordered.some(
      (r, i) =>
        r.position !== i + 1 ||
        (r.snapshot.actualPosition ?? r.position) !== ((first - 1 + i) % 6) + 1,
    )
  )
    errors.push(
      "Saved station visits must follow one forward six-station rotation.",
    );
  return errors;
}
