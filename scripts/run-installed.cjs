const { spawn, spawnSync } = require("node:child_process");
const { existsSync } = require("node:fs");
const { resolve } = require("node:path");
const net = require("node:net");

function validate(root, env) {
  if (!env.DATABASE_URL || !env.APP_ORIGIN)
    throw Error("Run Install CAOSCE first. Configuration is missing.");
  const origin = new URL(env.APP_ORIGIN);
  if (
    !["http:", "https:"].includes(origin.protocol) ||
    origin.username ||
    origin.password ||
    origin.pathname !== "/" ||
    origin.search ||
    origin.hash
  )
    throw Error("APP_ORIGIN must be the browser origin without a path.");
  if (origin.port !== "3000")
    throw Error("This launcher expects browser port 3000.");
  if (Number(env.PORT ?? 3001) !== 3001)
    throw Error("This launcher expects API port 3001.");
  for (const file of [
    "apps/api/dist/main.js",
    "apps/web/.next/BUILD_ID",
    "node_modules/next/dist/bin/next",
  ]) {
    if (!existsSync(resolve(root, file)))
      throw Error(
        "The application build is incomplete. Finish installation before starting.",
      );
  }
  return origin.origin;
}
async function available(port) {
  await new Promise((done, reject) => {
    const server = net.createServer();
    server.once("error", () =>
      reject(
        Error(
          `Port ${port} is already in use. Existing services were not stopped.`,
        ),
      ),
    );
    server.listen(port, "0.0.0.0", () => server.close(done));
  });
}
async function run() {
  const root = resolve(__dirname, "..");
  const origin = validate(root, process.env);
  await available(3000);
  await available(3001);
  const docker = spawnSync("docker", ["compose", "up", "-d", "--wait", "db"], {
    cwd: root,
    stdio: "inherit",
    windowsHide: true,
  });
  if (docker.error || docker.status !== 0)
    throw Error("Start Docker Desktop, then try Start CAOSCE again.");
  const children = [];
  let stopping = false;
  function stop(code) {
    if (stopping) return;
    stopping = true;
    clearTimeout(timeout);
    clearInterval(poll);
    for (const child of children) child.kill();
    process.exitCode = code;
  }
  const timeout = setTimeout(() => {
    console.error("Startup timed out. Check the messages above.");
    stop(1);
  }, 60000);
  let polling = false;
  const poll = setInterval(async () => {
    if (polling || stopping) return;
    polling = true;
    try {
      const response = await fetch("http://127.0.0.1:3000/api/health", {
        signal: AbortSignal.timeout(2000),
      });
      if (response.ok) {
        clearTimeout(timeout);
        clearInterval(poll);
        console.log(
          `\nCAOSCE is ready. Staff: ${origin}/login  Candidates: ${origin}/candidate`,
        );
        console.log(
          "Keep this window and Docker Desktop open. Press Ctrl+C here to stop CAOSCE. Saved data stays in the database.",
        );
      }
    } catch {
    } finally {
      polling = false;
    }
  }, 1000);
  for (const args of [
    [resolve(root, "apps/api/dist/main.js")],
    [
      resolve(root, "node_modules/next/dist/bin/next"),
      "start",
      resolve(root, "apps/web"),
      "--hostname",
      "0.0.0.0",
      "--port",
      "3000",
    ],
  ]) {
    const env =
      args.length > 1
        ? { ...process.env, NODE_ENV: "production" }
        : process.env;
    const child = spawn(process.execPath, args, {
      cwd: root,
      env,
      stdio: ["ignore", "inherit", "inherit"],
      windowsHide: true,
    });
    children.push(child);
    child.once("error", (error) => {
      console.error(error.message);
      stop(1);
    });
    child.once("exit", () => {
      if (!stopping) {
        console.error("An application service stopped.");
        stop(1);
      }
    });
  }
  process.once("SIGINT", () => stop(0));
  process.once("SIGTERM", () => stop(0));
}
module.exports = { validate, available };
if (require.main === module)
  run().catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
