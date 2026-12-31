import { queryOptions } from "@tanstack/react-query";
import axios from "../axios";
import { BACKEND_URL } from "../Config";

export type Session = {
  id: number;
  userAgent: string | null;
  createdAt: string;
  /** Whether it is the one being used. */
  current: boolean;
};
export type Account = {
  name: string;
  email: string;
  emailVerified: boolean;
  createdAt: string;
  hasPassword: boolean;
  google: boolean;
  sessions: Session[];
};

const ACCOUNT = `${BACKEND_URL}/api/account`;

export const accountQuery = queryOptions({
  queryKey: ["account"],
  queryFn: async () =>
    (await axios.get<{ account: Account }>(ACCOUNT)).data.account,
});

/** For accounts that only had Google. */
export const setPassword = (newPassword: string) =>
  axios.post(`${ACCOUNT}/password`, { newPassword });
/** Without a password there has to be a new one, saved in the same step. */
export const disconnectGoogle = (newPassword?: string) =>
  axios.post(`${ACCOUNT}/google/disconnect`, { newPassword });
/** Logs out one other device, or all of them. */
export const endSessions = (id?: number) =>
  axios.delete(`${ACCOUNT}/sessions${id ? `/${id}` : ""}`);
export const deleteAccount = (proof: { password?: string; email?: string }) =>
  axios.post(`${ACCOUNT}/delete`, proof);
