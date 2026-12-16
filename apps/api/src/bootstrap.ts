import { NestFactory } from "@nestjs/core";
import cookieParser from "cookie-parser";
import helmet from "helmet";
import express from "express";
import { AppModule } from "./app";
export async function createApp() {
  const app = await NestFactory.create(AppModule, {
    bodyParser: false,
    logger: process.env.NODE_ENV === "test" ? false : undefined,
  });
  app.use(helmet());
  app.use("/api/candidates/import", express.json({ limit: "256kb" }));
  app.use(
    "/api/examinations/:id/candidate-import",
    express.json({ limit: "256kb" }),
  );
  app.use("/api/examinations/:id/stations", express.json({ limit: "256kb" }));
  app.use("/api/stations", express.json({ limit: "256kb" }));
  app.use("/api/question-bank", express.json({ limit: "256kb" }));
  app.use(express.json({ limit: "32kb" }));
  app.use(cookieParser());
  app.use(
    (
      req: express.Request,
      res: express.Response,
      next: express.NextFunction,
    ) => {
      res.setHeader("Cache-Control", "no-store");
      if (
        !["GET", "HEAD", "OPTIONS"].includes(req.method) &&
        req.headers.origin !== process.env.APP_ORIGIN
      ) {
        res.status(403).json({ message: "Untrusted request origin" });
        return;
      }
      next();
    },
  );
  app.enableShutdownHooks();
  await app.init();
  return app;
}
