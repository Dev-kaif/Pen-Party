"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { isSignedOutError } from "../axios";
import { explain } from "../auth/fields";
import {
  authClient,
  ourAddress,
  settled,
  signOut,
  useAuthFeatures,
  useUser,
} from "../auth/session";
import { useLogOut } from "../auth/useLogOut";
import { apiErrorMessage } from "../canvas-ui/errors";
import { useConfirm } from "../confirm/confirm";
import { useNotification } from "../notification/notification";
import { roomsQuery, update } from "../rooms/queries";
import {
  accountQuery,
  deleteAccount,
  disconnectGoogle,
  endSessions,
  setPassword,
  type Session,
} from "./api";
import { describeDevice } from "./device";

const FAILED = "That did not work. Try again.";

/** Why Google sent someone back without being connected. */
function googleProblem(code: string) {
  if (code === "account_already_linked_to_different_user")
    return "This Google account belongs to another Pen Party account.";
  if (code === "email_does_not_match")
    return "Use the Google account that has the same email address.";
  return "Google could not be connected. Try again.";
}

/** Everything the profile page does. The two layouts only show it. */
export function useAccount() {
  const user = useUser();
  const router = useRouter();
  const client = useQueryClient();
  const confirm = useConfirm();
  const features = useAuthFeatures();
  const logOut = useLogOut();
  const { addNotification } = useNotification();
  const { data: account, isError, refetch } = useQuery(accountQuery);
  const [busy, setBusy] = useState<string | null>(null);

  const [typedName, setTypedName] = useState<string | null>(null);
  const [nameProblem, setNameProblem] = useState<string>();
  const savedName = user?.name ?? "";
  const name = typedName ?? savedName;

  // Google comes back with the reason in the address.
  useEffect(() => {
    const code = new URLSearchParams(window.location.search).get("error");
    if (!code) return;
    if (code !== "access_denied") addNotification("error", googleProblem(code));
    router.replace("/account");
  }, [addNotification, router]);

  const reload = () => client.invalidateQueries(accountQuery);

  /** Runs one thing at a time. Resolves to what went wrong, if anything. */
  async function run(
    what: string,
    action: () => Promise<unknown>,
    done?: string,
  ): Promise<string | null> {
    if (busy) return FAILED;
    setBusy(what);
    try {
      await action();
      if (done) addNotification("success", done);
      return null;
    } catch (error) {
      return isSignedOutError(error) ? "" : apiErrorMessage(error, FAILED);
    } finally {
      setBusy(null);
    }
  }
  const tell = (problem: string | null) => {
    if (problem) addNotification("error", problem);
  };

  return {
    user,
    account,
    failed: isError && !account,
    retry: () => void refetch(),
    busy,
    logOut: () => void logOut(),
    canUseGoogle: features.google,

    name,
    nameProblem,
    nameChanged: name.trim() !== savedName && !!user,
    setName: (next: string) => {
      setTypedName(next);
      setNameProblem(undefined);
    },
    async saveName() {
      if (busy || name.trim() === savedName) return;
      if (!name.trim()) return setNameProblem("Enter your name.");
      setBusy("name");
      const { error } = await settled(
        authClient.updateUser({ name: name.trim() }),
      );
      setBusy(null);
      if (error) {
        const { field, message } = explain(error);
        if (field === "name") setNameProblem(message);
        else addNotification("error", message);
        return;
      }
      addNotification("success", "Your name was changed.");
      // It is also in the lists of who is on a canvas.
      void client.invalidateQueries(roomsQuery);
      void client.invalidateQueries({ queryKey: ["room"] });
    },

    /** Returns what is wrong with either of the two, or null when it is done. */
    async changePassword(current: string, next: string) {
      if (busy) return null;
      if (!account?.hasPassword) {
        const problem = await run(
          "password",
          () => setPassword(next),
          "You can now also log in with your password.",
        );
        await reload();
        return problem ? { field: "next" as const, message: problem } : null;
      }
      setBusy("password");
      const { error } = await settled(
        authClient.changePassword({
          currentPassword: current,
          newPassword: next,
          revokeOtherSessions: true,
        }),
      );
      setBusy(null);
      if (error)
        return error.code === "INVALID_PASSWORD"
          ? {
              field: "current" as const,
              message: "This is not your current password.",
            }
          : { field: "next" as const, message: explain(error).message };
      addNotification(
        "success",
        "Password changed. Your other devices were logged out.",
      );
      void reload();
      return null;
    },

    async connectGoogle() {
      setBusy("google");
      const { error } = await settled(
        authClient.linkSocial({
          provider: "google",
          callbackURL: ourAddress("/account"),
          errorCallbackURL: ourAddress("/account"),
        }),
      );
      // Leaves for Google when it works.
      if (!error) return;
      setBusy(null);
      addNotification("error", explain(error).message);
    },
    /** For someone who has a password to fall back on. */
    async disconnectGoogle() {
      const agreed = await confirm({
        title: "Disconnect Google?",
        description: `From then on you log in with ${account?.email} and your password.`,
        action: "Disconnect",
        danger: true,
      });
      if (!agreed) return;
      tell(
        await run(
          "google",
          () => disconnectGoogle(),
          "Google is disconnected.",
        ),
      );
      void reload();
    },
    /** Both or neither, so there is always a way to log in. */
    async replaceGoogle(newPassword: string) {
      const problem = await run(
        "replace",
        () => disconnectGoogle(newPassword),
        "Password set, and Google is disconnected.",
      );
      if (problem === null) await reload();
      return problem;
    },

    async endSession(session: Session) {
      const { name } = describeDevice(session.userAgent);
      const problem = await run(
        `session ${session.id}`,
        () => endSessions(session.id),
        `${name} was logged out.`,
      );
      if (problem === null)
        await update<NonNullable<typeof account>>(
          client,
          accountQuery,
          (before) => ({
            ...before,
            sessions: before.sessions.filter(({ id }) => id !== session.id),
          }),
        );
      tell(problem);
      void reload();
    },
    async endOtherSessions() {
      const agreed = await confirm({
        title: "Log out all other devices?",
        description: "You stay logged in here.",
        action: "Log out others",
        danger: true,
      });
      if (!agreed) return;
      tell(
        await run(
          "sessions",
          () => endSessions(),
          "All other devices were logged out.",
        ),
      );
      void reload();
    },

    async deleteAccount(proof: string) {
      const problem = await run("delete", () =>
        deleteAccount(
          account?.hasPassword ? { password: proof } : { email: proof },
        ),
      );
      if (problem !== null) return problem;
      // The session is gone already. This forgets it here as well.
      await signOut();
      addNotification("success", "Your account was deleted.");
      return null;
    },
  };
}

export type AccountBoard = ReturnType<typeof useAccount>;
export type LayoutProps = { board: AccountBoard };
