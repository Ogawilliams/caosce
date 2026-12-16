import EmbeddedPostgres from "embedded-postgres";
import { spawn, execFile } from "node:child_process";
import { promisify } from "node:util";
import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";
import { createServer } from "node:net";
const execFileAsync = promisify(execFile);
import { randomBytes } from "node:crypto";
import { resolve } from "node:path";
async function main() {
  const password = randomBytes(24).toString("hex");
  const databaseDir = resolve("work", `test-pg-${Date.now()}`);
  const port = await new Promise<number>((done, reject) => {
    const socket = createServer();
    socket.on("error", reject);
    socket.listen(0, "127.0.0.1", () => {
      const address = socket.address();
      if (!address || typeof address === "string")
        throw new Error("No test port assigned");
      socket.close(() => done(address.port));
    });
  });
  const pg = new EmbeddedPostgres({
    databaseDir,
    user: "postgres",
    password,
    port,
    persistent: true,
    authMethod: "scram-sha-256",
    initdbFlags: ["--encoding=UTF8", "--no-locale"],
    postgresFlags: ["-h", "127.0.0.1"],
    onLog: console.log,
    onError: console.error,
  });
  let started = false;
  try {
    await pg.initialise();
    await pg.start();
    started = true;
    await pg.createDatabase("caosce_test");
    const code = await new Promise<number | null>((done, reject) => {
      const child = spawn(
        process.execPath,
        [
          "--import",
          "tsx",
          "--test",
          "--test-concurrency=1",
          ...(process.argv.slice(2).length
            ? process.argv.slice(2)
            : [
                "tests/security.test.ts",
                "tests/result-sheet.test.ts",
                "tests/delivery.test.ts",
                "tests/multi-question.test.ts",
                "tests/draft-recovery.test.ts",
                "tests/device-vault.test.ts",
                "tests/candidate-vault.test.ts",
                "tests/assessments.test.ts",
                "tests/examiner-concurrency.test.ts",
                "tests/scoring.test.ts",
                "tests/stations.test.ts",
                "tests/question-bank.test.ts",
                "tests/integration.test.ts",
                "tests/people.test.ts",
                "tests/assignment-workflow.test.ts",
                "tests/candidate-import.test.ts",
                "tests/candidate-search.test.ts",
                "tests/enrolment-import.test.ts",
                "tests/circuit.test.ts",
                "tests/team-plans.test.ts",
                "tests/team-start.test.ts",
                "tests/station-movement.test.ts",
                "tests/station-pairing.test.ts",
              ]),
        ],
        {
          stdio: "inherit",
          env: {
            ...process.env,
            TEST_DATABASE_URL: `postgres://postgres:${password}@127.0.0.1:${port}/caosce_test`,
          },
        },
      );
      child.on("error", reject);
      child.on("exit", done);
    });
    process.exitCode = code ?? 1;
  } finally {
    if (started && process.platform === "win32") {
      // pg_ctl requests a graceful stop; the package's Windows taskkill cleanup
      // can hang in restricted environments and force-kills the database.
      const localRequire = createRequire(require.resolve("embedded-postgres"));
      const binaries = await import(
        pathToFileURL(localRequire.resolve("@embedded-postgres/windows-x64"))
          .href
      );
      await execFileAsync(binaries.pg_ctl, [
        "stop",
        "-D",
        databaseDir,
        "-m",
        "fast",
        "-w",
        "-t",
        "15",
      ]);
    } else if (started) {
      await pg.stop();
    }
  }
}
// The embedded helper registers a beforeExit hook that otherwise forces zero.
// Cleanup above is complete before we propagate the test process result.
main()
  .then(() => process.exit(Number(process.exitCode ?? 0)))
  .catch((e) => {
    console.error(e);
    process.exit(1);
  });
