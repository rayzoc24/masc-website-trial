import express, { type Request, type Response } from "express";
import morgan from "morgan";
import cors from "cors";
import cookieParser from "cookie-parser";
import helmet from "helmet";
import rateLimit from "express-rate-limit";

import { errorHandler } from "./middlewares/errorHandler.ts";
import AuthRouter from "./routes/auth.routes.ts";
import EventsRouter from "./routes/event.routes.ts";
import FeedbackRouter from "./routes/feedback.routes.ts";
import BlogRouter from "./routes/blog.routes.ts";
import { Event } from "./models/events.model.ts";
import { User } from "./models/user.model.ts";
import asyncHandler from "./utils/asyncHandler.ts";
import { checkAuth } from "./middlewares/auth.middleware.ts";
import uploadImage, { upload } from "./utils/supabse.ts";
import { getTeamJson, uploadTeamJson } from "./utils/teams.ts";
import ApiError from "./utils/apiError.ts";
import { NOT_FOUND } from "./constants/status-codes.ts";

const app = express();

// Request ID tracking
app.use((req, res, next) => {
  const reqId = (req.headers["x-request-id"] as string) || crypto.randomUUID();
  (req as any).id = reqId;
  res.setHeader("x-request-id", reqId);
  next();
});

// Security headers
app.use(
  helmet({
    contentSecurityPolicy: false,
    crossOriginResourcePolicy: { policy: "cross-origin" },
  }),
);

app.use(express.json({ limit: "10mb" }));
app.use(
  express.urlencoded({
    limit: "10mb",
    extended: true,
  }),
);

app.use(
  cors({
    origin: process.env.STATUS! === "DEV" ? "http://localhost:3000" : process.env.CLIENT_URL,
    credentials: true,
  }),
);

app.use(cookieParser());

app.use(
  morgan(
    "\x1b[36m:date[web]\x1b[0m \x1b[33m:method\x1b[0m (\x1b[34m:url\x1b[0m) Status[\x1b[32m:status\x1b[0m] - [\x1b[35m:response-time ms\x1b[0m]",
  ),
);

// Rate limiter for authentication routes
const isDevMode = process.env.STATUS === "DEV";
const authLimiter = rateLimit({
  windowMs: isDevMode ? 1 * 60 * 1000 : 15 * 60 * 1000,
  max: isDevMode ? 60 : 10,
  standardHeaders: true,
  legacyHeaders: false,
  handler: (_req, _res, next) => {
    next(new ApiError(429, "Too many attempts, try again in a minute", "TOO_MANY_REQUESTS"));
  },
});

app.get("/", (_req: Request, res: Response) => {
  res.send("server is up!!");
});

app.get(
  "/stats",
  asyncHandler(async (_req: Request, res: Response) => {
    const eventCount = await Event.countDocuments();
    const userCount = await User.countDocuments();

    res.status(200).json({ eventCount, userCount, message: "stats fetched successfully" });
  }),
);

app.use("/auth/login", authLimiter);
app.use("/auth/register", authLimiter);
app.use("/auth", AuthRouter);
app.use("/events", EventsRouter);
app.use("/feedbacks", FeedbackRouter);
app.use("/blogs", BlogRouter);

app.post("/image-to-url", checkAuth, upload.single("image"), uploadImage);

app.get("/teams", getTeamJson);
app.put("/teams", checkAuth, uploadTeamJson);

// Catch-all 404 handler for unknown routes
app.use((req, _res, next) => {
  next(new ApiError(NOT_FOUND, `Route not found: ${req.method} ${req.originalUrl}`, "NOT_FOUND"));
});

// Centralized error handler
app.use(errorHandler);

export default app;
