"use client";

import { createApiClient } from "@ata/api-client";

const API_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000";

export function getTokens() {
  if (typeof window === "undefined") return { access: null, refresh: null };
  return {
    access: localStorage.getItem("ata_access"),
    refresh: localStorage.getItem("ata_refresh"),
  };
}

export function setTokens(access: string, refresh: string) {
  localStorage.setItem("ata_access", access);
  localStorage.setItem("ata_refresh", refresh);
}

export function clearTokens() {
  localStorage.removeItem("ata_access");
  localStorage.removeItem("ata_refresh");
}

export const api = createApiClient({
  baseUrl: API_URL,
  getAccessToken: () => getTokens().access,
  onUnauthorized: () => {
    clearTokens();
    if (typeof window !== "undefined" && !["/login", "/register", "/verify-email"].includes(window.location.pathname)) {
      window.location.href = "/login";
    }
  },
});

export function wsUrl(conversationId: string, token: string) {
  const base = API_URL.replace(/^http/, "ws");
  return `${base}/ws/conversations/${conversationId}?token=${encodeURIComponent(token)}`;
}
