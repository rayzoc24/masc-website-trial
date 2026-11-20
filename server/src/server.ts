import app from "./app";
import connectDB from "./utils/db";
import logger from "./utils/logger";

const port = process.env.PORT || 8080;

// Process-level unhandled rejection handler
process.on("unhandledRejection", (reason: any) => {
  logger.error({
    message: "Unhandled Rejection at Promise",
    error: reason?.message || String(reason),
    stack: reason?.stack,
  });
});

// Process-level uncaught exception handler
process.on("uncaughtException", (error: Error) => {
  logger.fatal({
    message: "Uncaught Exception thrown",
    error: error.message,
    stack: error.stack,
  });
});

const startServer = async () => {
  const db = await connectDB();

  if (db) {
    app.listen(port, () => logger.info(`Server is running at ${port}, DB connected to host ${db.connection.host}`));
  } else {
    logger.fatal("Shutting down the server, due to failure in DB connection");
    process.exit(1);
  }
};

startServer();
