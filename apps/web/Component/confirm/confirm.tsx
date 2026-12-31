"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { usePathname } from "next/navigation";
import { LoaderCircle } from "lucide-react";
import { Button } from "../canvas-ui/controls";
import { Fold } from "../Fold";

type Question = {
  title: string;
  description: string;
  /** Says what happens, such as "Delete room". */
  action: string;
  /** For actions that lose something. */
  danger?: boolean;
  /** Something to know first. The action waits until this is found out. */
  check?: Promise<string | null>;
};
type Ask = (question: Question) => Promise<boolean>;

const ConfirmContext = createContext<Ask | undefined>(undefined);

/** Returns a function that asks and resolves to true if the person agrees. */
export function useConfirm() {
  const ask = useContext(ConfirmContext);
  if (!ask) throw new Error("useConfirm must be used within a ConfirmProvider");
  return ask;
}

export function ConfirmProvider({ children }: { children: ReactNode }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const answer = useRef<((agreed: boolean) => void) | null>(null);
  // Kept after closing, so the text does not vanish before the dialog does.
  const [question, setQuestion] = useState<Question | null>(null);
  const path = usePathname();
  const [checked, setChecked] = useState<{
    question: Question;
    warning: string | null;
  } | null>(null);
  const warning = checked?.question === question ? checked?.warning : null;
  const checking = !!question?.check && checked?.question !== question;

  const settle = useCallback((agreed: boolean) => {
    const resolve = answer.current;
    answer.current = null;
    dialog.current?.close();
    resolve?.(agreed);
  }, []);

  const ask = useCallback<Ask>(
    (next) =>
      new Promise((resolve) => {
        answer.current?.(false);
        answer.current = resolve;
        setQuestion(next);
        void next.check?.then((warning) =>
          setChecked({ question: next, warning }),
        );
        if (!dialog.current?.open) dialog.current?.showModal();
      }),
    [],
  );

  // A question about a page makes no sense once that page is gone.
  // biome-ignore lint/correctness/useExhaustiveDependencies: the path is what tells that the page is gone.
  useEffect(() => () => settle(false), [path, settle]);

  return (
    <ConfirmContext.Provider value={ask}>
      {children}
      {/* biome-ignore lint/a11y/useKeyWithClickEvents: only the backdrop is clicked. Escape does the same. */}
      <dialog
        ref={dialog}
        role="alertdialog"
        aria-labelledby="confirm-title"
        aria-describedby="confirm-description"
        // Escape closes the dialog without a button.
        onClose={() => {
          if (!dialog.current?.open) settle(false);
        }}
        onClick={(event) => {
          if (event.target === dialog.current) settle(false);
        }}
        className="canvas-panel canvas-pop m-auto w-[min(400px,calc(100vw-2rem))]  p-0 text-(--ink) backdrop:bg-[#111110]/60"
      >
        <div className="p-6">
          <h2
            id="confirm-title"
            className="text-base font-semibold wrap-break-word"
          >
            {question?.title}
          </h2>
          <p
            id="confirm-description"
            className="mt-2 text-[13px] leading-relaxed text-(--hint)"
          >
            {question?.description}
          </p>
          <Fold open={!!warning}>
            <p
              role="status"
              className="mt-4 bg-(--mark) px-3 py-2 text-sm font-bold wrap-break-word text-(--on-mark)"
            >
              {warning}
            </p>
          </Fold>
          <div className="mt-6 flex justify-end gap-2">
            {/* First, so it has the focus and Enter does no harm. */}
            <Button onClick={() => settle(false)}>Cancel</Button>
            <Button
              tone={question?.danger ? "danger" : "primary"}
              disabled={checking}
              onClick={() => settle(true)}
            >
              {checking && (
                <LoaderCircle
                  aria-label="Checking who is there"
                  size={14}
                  className="animate-spin"
                />
              )}
              {question?.action}
            </Button>
          </div>
        </div>
      </dialog>
    </ConfirmContext.Provider>
  );
}
