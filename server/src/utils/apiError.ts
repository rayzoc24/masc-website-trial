import type { HttpStatusCode } from "../constants/status-codes.ts";

class ApiError extends Error {
  constructor(
    public statusCode: HttpStatusCode,
    override message: string,
    public errorCode?: string,
    public details?: any[],
  ) {
    super(message);
    this.name = "ApiError";
  }
}

export default ApiError;
