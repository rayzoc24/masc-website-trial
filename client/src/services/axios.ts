import axios, { type AxiosError } from "axios";
import Cookies from "js-cookie";
import { toasty } from "@/components/ToastProvider";

export interface ApiErrorPayload {
  success: false;
  error: {
    code: string;
    message: string;
    details?: { path: string; message: string }[];
  };
  requestId?: string;
  debug?: any;
}

const axiosInstance = axios.create({
  baseURL: process.env.NEXT_PUBLIC_BACKENDURL || "http://localhost:8080",
  withCredentials: true,
});

axiosInstance.interceptors.request.use((config) => {
  const token =
    Cookies.get("jwt") ||
    (typeof window !== "undefined" ? localStorage.getItem("masc_jwt") : null);
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

axiosInstance.interceptors.response.use(
  (response) => response,
  (error: AxiosError<ApiErrorPayload | any>) => {
    // 1. Network Failure / Server Down
    if (!error.response) {
      const networkMessage = "Can't reach the server. Check your connection.";
      toasty(networkMessage);
      error.message = networkMessage;
      return Promise.reject(error);
    }

    const { status, data, headers } = error.response;
    const errorPayload = data?.error || {};
    const errorCode = errorPayload.code || (data as any)?.errorCode || "UNKNOWN_ERROR";
    const rawMessage = errorPayload.message || (data as any)?.message;
    const details = errorPayload.details || (data as any)?.errors;
    const requestId = data?.requestId || headers?.["x-request-id"];

    let friendlyMessage = rawMessage || "An error occurred. Please try again.";

    // Handle specific status codes
    switch (status) {
      case 401:
        if (errorCode === "TOKEN_EXPIRED") {
          friendlyMessage = "Your session has expired. Please log in again.";
          Cookies.remove("jwt");
          toasty(friendlyMessage);
          if (typeof window !== "undefined" && !window.location.pathname.startsWith("/login")) {
            window.location.href = `/login?redirect=${encodeURIComponent(window.location.pathname)}`;
          }
        } else if (errorCode === "TOKEN_INVALID") {
          friendlyMessage = "Invalid session. Please log in again.";
          Cookies.remove("jwt");
          toasty(friendlyMessage);
        } else {
          const isSilentCheck = error.config?.url?.includes("/auth/check");
          if (!isSilentCheck) {
            toasty(friendlyMessage || "Please log in to continue.");
          }
        }
        break;

      case 403:
        friendlyMessage = rawMessage || "You don't have permission to perform this action.";
        toasty(friendlyMessage);
        break;

      case 404:
        friendlyMessage = rawMessage || "The requested resource was not found.";
        const isBackgroundCheck = error.config?.url?.includes("/teams");
        if (!isBackgroundCheck) {
          toasty(friendlyMessage);
        }
        break;

      case 409:
        friendlyMessage = rawMessage || "Conflict: resource already exists.";
        toasty(friendlyMessage);
        break;

      case 422:
        friendlyMessage = rawMessage || "Validation failed. Please check form fields.";
        toasty(friendlyMessage);
        break;

      case 429:
        friendlyMessage = "Too many attempts, try again in a minute";
        toasty(friendlyMessage);
        break;

      default:
        if (status >= 500) {
          friendlyMessage = requestId
            ? `Something went wrong on our side. Reference: ${requestId}`
            : "Something went wrong on our side. Please try again later.";
          toasty(friendlyMessage);
        } else {
          toasty(friendlyMessage);
        }
        break;
    }

    (error as any).formattedMessage = friendlyMessage;
    (error as any).code = errorCode;
    (error as any).details = details;
    (error as any).requestId = requestId;

    return Promise.reject(error);
  },
);

export default axiosInstance;
