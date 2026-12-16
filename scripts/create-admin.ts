import { Pool } from "pg";
import { randomUUID } from "node:crypto";
import { hashPassword } from "../apps/api/src/security";
async function main() {
  if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL is required");
  const username = process.env.ADMIN_USERNAME?.trim().toLowerCase();
  const password = process.env.ADMIN_PASSWORD;
  if (!username || !password || password.length < 14)
    throw new Error(
      "Set ADMIN_USERNAME and ADMIN_PASSWORD (at least 14 characters). No default credentials are provided.",
    );
  const pool = new Pool({ connectionString: process.env.DATABASE_URL });
  try {
    const c = await pool.connect();
    try {
      await c.query("BEGIN");
      const id = randomUUID();
      await c.query(
        `INSERT INTO users(id,username,display_name,password_hash,role) VALUES($1,$2,$3,$4,'SUPER_ADMIN')`,
        [id, username, "System administrator", await hashPassword(password)],
      );
      await c.query(
        `INSERT INTO audit_events(id,actor_id,action) VALUES($1,$2,'ADMIN_BOOTSTRAPPED')`,
        [randomUUID(), id],
      );
      await c.query("COMMIT");
      console.log("Administrator created.");
    } catch (e) {
      await c.query("ROLLBACK");
      throw e;
    } finally {
      c.release();
    }
  } finally {
    await pool.end();
  }
}
main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
