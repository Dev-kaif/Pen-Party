"use client";

import { useState, type ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import axios from "./axios";
import { useUser } from "./auth/session";

/** The server understood and said no, so asking again will not help. */
export function isRefusal(error: unknown) {
  const status = axios.isAxiosError(error) ? (error.response?.status ?? 0) : 0;
  return status >= 400 && status < 500 && status !== 408 && status !== 429;
}

const newClient = () =>
  new QueryClient({
    defaultOptions: {
      queries: {
        retry: (failures, error) => failures < 2 && !isRefusal(error),
        // Browsers can be wrong about being offline. A request finds out.
        networkMode: "always",
      },
      mutations: { networkMode: "always" },
    },
  });

/**
 * Remembers what was loaded, in memory only. Everyone who logs in gets an
 * empty memory, so nothing of one person can be shown to the next.
 */
export function QueryProvider({ children }: { children: ReactNode }) {
  const id = useUser()?.id;
  const [memory, setMemory] = useState(() => ({ id, client: newClient() }));
  let { client } = memory;
  if (memory.id !== id) {
    client = newClient();
    setMemory({ id, client });
  }
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}
