import { createApp } from "./bootstrap";
async function main() {
  if (!process.env.DATABASE_URL || !process.env.APP_ORIGIN)
    throw new Error("DATABASE_URL and APP_ORIGIN are required");
  if (
    process.env.NODE_ENV === "production" &&
    process.env.COOKIE_SECURE !== "true"
  )
    throw new Error("Production requires secure cookies and HTTPS");
  const app = await createApp();
  await app.listen(Number(process.env.PORT ?? 3001), "127.0.0.1");
}
main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
