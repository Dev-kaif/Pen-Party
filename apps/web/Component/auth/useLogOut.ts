import { useConfirm } from "../confirm/confirm";
import { useNotification } from "../notification/notification";
import { signOut } from "./session";

/** Asks, logs out, and says how that went. */
export function useLogOut() {
  const confirm = useConfirm();
  const { addNotification } = useNotification();
  return async () => {
    const agreed = await confirm({
      title: "Log out?",
      description: "Your canvases stay here for when you log in again.",
      action: "Log out",
    });
    if (!agreed) return;
    if (await signOut())
      addNotification("success", "You have been logged out.");
    else
      addNotification(
        "error",
        "You are still logged in, as the server could not be reached. Try again.",
      );
  };
}
