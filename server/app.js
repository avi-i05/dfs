import express from "express";
import session from "express-session";
import connectPgSimple from "connect-pg-simple";
import helmet from "helmet";
import path from "node:path";
import { pool } from "./db/pool.js";
import { authLimiter } from "./config/auth-limiter.js";
import { frontendBuildPath } from "./config/paths.js";
import { errorHandler } from "./middleware/error-handler.js";
import { validateRequestOrigin } from "./middleware/request-security.middleware.js";
import { createAuthRouter } from "./routes/auth.routes.js";
import { createProfileRouter } from "./routes/profile.routes.js";
import fileRouter from "./routes/file.routes.js";
import folderRouter from "./routes/folder.routes.js";
import adminRouter from "./routes/admin.routes.js";
import shareRouter from "./routes/share.routes.js";

const sessionSecret = process.env.SESSION_SECRET;
if (!sessionSecret || Buffer.byteLength(sessionSecret) < 32) {
  throw new Error("Set SESSION_SECRET to a random value at least 32 bytes long in your local .env file.");
}

export function createApp() {
  const app = express();
  const PgSession = connectPgSimple(session);
  if (process.env.NODE_ENV === "production") app.set("trust proxy", 1);
  app.disable("x-powered-by");
  app.use(helmet({ contentSecurityPolicy: { directives: {
    styleSrc: ["'self'", "'unsafe-inline'", "https://fonts.googleapis.com"],
    fontSrc: ["'self'", "https://fonts.gstatic.com", "data:"],
    upgradeInsecureRequests: null,
  } } }));
  app.use(express.text({ type: "text/plain", limit: "2mb" }));
  app.use(express.json({ limit: "20kb" }));
  app.use((req, res, next) => { if (req.body === undefined) req.body = {}; next(); });
  app.use("/api", (req, res, next) => { res.setHeader("Cache-Control", "no-store"); next(); });
  app.use(session({
    name: "dfs.sid",
    store: new PgSession({ pool, tableName: "user_sessions", createTableIfMissing: true, pruneSessionInterval: 15 }),
    secret: sessionSecret,
    resave: false,
    saveUninitialized: false,
    cookie: { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", maxAge: 7 * 24 * 60 * 60 * 1000 },
  }));
  app.use(validateRequestOrigin);
  app.use(express.static(frontendBuildPath));
  app.use("/api/auth", createAuthRouter(authLimiter));
  app.use("/api/profile", createProfileRouter(authLimiter));
  app.use("/api/files", fileRouter);
  app.use("/api/folders", folderRouter);
  app.use("/api/shared-with-me", shareRouter);
  app.use("/api/admin", adminRouter);
  app.use((req, res, next) => {
    if (req.method === "GET" && !req.path.startsWith("/api/")) return res.sendFile(path.join(frontendBuildPath, "index.html"), error => error && next(error));
    next();
  });
  app.use(errorHandler);
  return app;
}
