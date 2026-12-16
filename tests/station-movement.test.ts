import { test } from "node:test";
import assert from "node:assert/strict";
import {
  movementProjection,
  movementGuidance,
} from "../apps/api/src/station-movement";

test("Movement projection follows frozen physical routes and excludes future examination content", () => {
  for (let start = 1; start <= 6; start++) {
    const rows = Array.from({ length: 6 }, (_, i) => {
      const physical = ((start - 1 + i) % 6) + 1;
      return {
        position: i + 1,
        snapshot: {
          actualPosition: physical,
          stationType: physical % 2 ? "ASSESSED" : "QUESTION",
          candidateInstructions: "PRIVATE PROMPT",
          mcq: { correctOptionId: "SECRET", options: ["PRIVATE CHOICE"] },
          name: "Private title",
        },
      };
    });
    const movement = movementProjection(rows.reverse(), 1);
    assert.equal(movement.visits.length, 6);
    assert.equal(movement.visits[0].position, start);
    assert.equal(movement.visits[1].position, (start % 6) + 1);
    assert(
      !JSON.stringify(movement).match(/PRIVATE|SECRET|mcq|Instructions|name/),
    );
    for (const visit of movement.visits)
      assert.deepEqual(Object.keys(visit).sort(), [
        "kind",
        "position",
        "visit",
      ]);
  }
  const legacy = movementProjection(
    [{ position: 1, snapshot: { stationType: "ASSESSED" } }],
    1,
  );
  assert.equal(legacy.visits[0].position, 1);
});
test("Movement guidance distinguishes waiting, current, offline cutoff, final station and cancellation", () => {
  const visits = Array.from({ length: 6 }, (_, i) => ({
    position: ((5 + i) % 6) + 1,
    visit: i + 1,
    kind:
      (((5 + i) % 6) + 1) % 2 ? ("ASSESSED" as const) : ("QUESTION" as const),
  }));
  const movement = { currentVisit: 1, visits };
  assert.equal(
    movementGuidance(movement, "READY", false).heading,
    "Start at Station 6 · Question",
  );
  assert.equal(movementGuidance(movement, "RUNNING", false).next?.position, 1);
  const locked = movementGuidance(movement, "RUNNING", true);
  assert.equal(locked.heading, "Station 6 locked");
  assert.match(locked.detail, /Next scheduled station: Station 1/);
  assert.match(locked.detail, /schedule may have advanced/);
  const last = movementGuidance(
    { ...movement, currentVisit: 6 },
    "RUNNING",
    true,
  );
  assert.equal(last.next, null);
  assert.match(last.detail, /final station/);
  const complete = movementGuidance(
    { ...movement, currentVisit: 7 },
    "FINISHED",
    false,
  );
  assert.equal(complete.next, null);
  assert.equal(complete.heading, "Examination complete");
  const cancelled = movementGuidance(movement, "CANCELLED", false);
  assert.equal(cancelled.next, null);
  assert.match(cancelled.detail, /Do not continue/);
  assert.equal(
    movementGuidance({ ...movement, currentVisit: 99 }, "RUNNING", false)
      .heading,
    "Confirm your station",
  );
});
