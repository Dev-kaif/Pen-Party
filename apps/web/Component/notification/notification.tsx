"use client";
import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { AlertCircle, CheckCircle, Info, X, XCircle } from "lucide-react";

type NotificationType = "success" | "error" | "warning" | "info";
type NotificationData = {
  id: number;
  type: NotificationType;
  message: string;
  leaving?: boolean;
};
type NotificationContextType = {
  addNotification: (type: NotificationType, message: string) => void;
};

const icons: Record<NotificationType, ReactNode> = {
  success: <CheckCircle size={18} className="text-(--ink)" />,
  error: <XCircle size={18} className="text-(--danger)" />,
  warning: <AlertCircle size={18} className="text-(--ink)" />,
  info: <Info size={18} className="text-sky-400" />,
};

/** As long as it takes in the styles. */
const LEAVE_MS = 200;

const NotificationContext = createContext<NotificationContextType | undefined>(
  undefined,
);

export const useNotification = () => {
  const context = useContext(NotificationContext);
  if (!context)
    throw new Error(
      "useNotification must be used within a NotificationProvider",
    );
  return context;
};

export const NotificationProvider = ({ children }: { children: ReactNode }) => {
  const [notifications, setNotifications] = useState<NotificationData[]>([]);
  const nextId = useRef(0);

  const removeNotification = useCallback((id: number) => {
    setNotifications((current) =>
      current.map((item) =>
        item.id === id ? { ...item, leaving: true } : item,
      ),
    );
    setTimeout(
      () =>
        setNotifications((current) => current.filter((item) => item.id !== id)),
      LEAVE_MS,
    );
  }, []);

  const addNotification = useCallback(
    (type: NotificationType, message: string) => {
      const id = nextId.current++;
      setNotifications((current) => [
        // Repeating a message restarts it instead of stacking copies.
        ...current.filter((item) => item.message !== message).slice(-3),
        { id, type, message },
      ]);
      // Longer messages stay long enough to be read.
      const duration = Math.min(9000, 3000 + message.length * 35);
      setTimeout(() => removeNotification(id), duration);
    },
    [removeNotification],
  );
  const value = useMemo(() => ({ addNotification }), [addNotification]);

  return (
    <NotificationContext.Provider value={value}>
      {children}
      <div
        aria-live="polite"
        className="pointer-events-none fixed left-1/2 top-16 z-100 flex w-[min(420px,calc(100vw-2rem))] -translate-x-1/2 flex-col items-center"
      >
        {notifications.map((item) => (
          <div
            key={item.id}
            role={item.type === "error" ? "alert" : "status"}
            data-leaving={item.leaving}
            className="toast"
          >
            <div className="min-h-0">
              <div className="canvas-panel pointer-events-auto mb-2 flex max-w-full items-start gap-2.5  px-3.5 py-2.5 text-sm text-(--ink)">
                <span className="mt-px shrink-0">{icons[item.type]}</span>
                <span className="min-w-0 wrap-break-word">{item.message}</span>
                <button
                  type="button"
                  aria-label="Dismiss"
                  onClick={() => removeNotification(item.id)}
                  className="canvas-press -mr-1 shrink-0  p-0.5 text-(--hint) hover:text-(--ink)"
                >
                  <X size={16} />
                </button>
              </div>
            </div>
          </div>
        ))}
      </div>
    </NotificationContext.Provider>
  );
};
