"use client";

import { useEffect, useId, useRef, useState, type SubmitEvent } from "react";
import { createPortal } from "react-dom";
import { Icon } from "@/components/catalog/icons";
import type { HomeScope } from "@/catalog/domain/vocabulary";
import styles from "./feedback.module.css";

type Action =
  | { type: "feedback" }
  | { type: "suggestion"; scope: HomeScope }
  | { type: "correction"; name: string; path: string };

function title(action: Action) {
  if (action.type === "correction") {
    return "Report an error";
  }
  if (action.type === "feedback") {
    return "Send feedback";
  }
  return action.scope === "it" ? "Suggest a conference" : "Suggest a festival";
}

export function FeedbackButton(props: Action & { onOpen?: () => void }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        className={
          props.type === "correction"
            ? `${styles.trigger} ${styles.correction}`
            : styles.trigger
        }
        aria-haspopup="dialog"
        onClick={() => {
          props.onOpen?.();
          setOpen(true);
        }}
      >
        {title(props)}
      </button>
      {open &&
        createPortal(
          <FeedbackDialog action={props} dismiss={() => setOpen(false)} />,
          document.body,
        )}
    </>
  );
}

const labels = {
  feedback: {
    message: "What would you like to tell us?",
    submit: "Send feedback",
  },
  correction: { message: "What needs to change?", submit: "Send report" },
  suggestion: {
    message: "Additional details (optional)",
    submit: "Send suggestion",
  },
};

function failure(status: number) {
  switch (status) {
    case 429:
      return "Too many requests. Please try again in 10 minutes.";
    case 404:
      return "This event is no longer available. Please email hello@eventroam.org.";
    case 400:
      return "Check your entries and try again.";
    default:
      return "We could not confirm delivery. Please try again.";
  }
}

function FeedbackDialog({
  action,
  dismiss,
}: Readonly<{
  action: Action;
  dismiss: () => void;
}>) {
  const dialog = useRef<HTMLDialogElement>(null);
  const heading = useId();
  const [state, setState] = useState<"draft" | "sending" | "sent">("draft");
  const [error, setError] = useState("");
  const draftId = useRef<string | null>(null);
  const suggest = action.type === "suggestion";
  const sending = state === "sending";

  useEffect(() => {
    dialog.current?.showModal();
  }, []);

  async function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    if (sending) {
      return;
    }
    const data = new FormData(event.currentTarget);
    const fields = Object.fromEntries(
      [...data]
        .map(([key, value]) => [key, String(value).trim()])
        .filter(([, value]) => value),
    );
    if (suggest ? !fields.eventName : !fields.message) {
      setError(suggest ? "Enter the event name." : "Enter a message.");
      return;
    }
    setError("");
    setState("sending");
    try {
      draftId.current ??= crypto.randomUUID();
      const response = await fetch("/api/feedback", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...fields,
          type: action.type,
          id: draftId.current,
          path: action.type === "correction" ? action.path : undefined,
        }),
        signal: AbortSignal.timeout(15000),
      });
      if (response.status === 204) {
        setState("sent");
        return;
      }
      setError(failure(response.status));
    } catch {
      setError(failure(0));
    }
    setState("draft");
  }

  const sourceField = (
    <label>
      {suggest ? "Official website or announcement" : "Source link (optional)"}
      <input
        name="sourceUrl"
        type="url"
        pattern="https?://.+"
        title="Enter a link that starts with https:// or http://"
        placeholder="https://"
        required={suggest}
        maxLength={2048}
      />
    </label>
  );

  return (
    <dialog
      ref={dialog}
      className={styles.dialog}
      aria-labelledby={heading}
      onClose={dismiss}
    >
      <button
        type="button"
        aria-label="Close"
        className={styles.close}
        onClick={() => dialog.current?.close()}
      >
        <Icon name="close" />
      </button>
      {state === "sent" ? (
        <div className={styles.content} role="status">
          <h2 id={heading}>Thank you!</h2>
          <p>
            {action.type === "feedback"
              ? "We received your feedback."
              : "We will check the information before we update the catalog."}
          </p>
          <button
            type="button"
            className={styles.primary}
            onClick={() => dialog.current?.close()}
          >
            Done
          </button>
        </div>
      ) : (
        <form
          onSubmit={submit}
          onInput={() => {
            draftId.current = null;
            setError("");
          }}
        >
          <fieldset disabled={sending} className={styles.content}>
            <h2 id={heading}>{title(action)}</h2>
            {action.type === "correction" && (
              <p className={styles.target}>{action.name}</p>
            )}
            <input hidden tabIndex={-1} autoComplete="off" name="website" />
            {suggest && (
              <>
                <label>
                  {action.scope === "it" ? "Conference" : "Festival"} name
                  <input name="eventName" maxLength={200} required />
                </label>
                {sourceField}
              </>
            )}
            <label>
              {labels[action.type].message}
              <textarea
                name="message"
                rows={suggest ? 3 : 5}
                required={!suggest}
                maxLength={2000}
              />
            </label>
            {action.type === "correction" && sourceField}
            <label>
              Email for a reply (optional)
              <input
                name="email"
                type="email"
                autoComplete="email"
                maxLength={254}
              />
            </label>
            <p className={styles.note}>
              Eventroam may use AI to review your message.{" "}
              <a
                href="/privacy#feedback"
                target="_blank"
                rel="noopener noreferrer"
              >
                Privacy policy
              </a>
            </p>
            {error && (
              <p role="alert" className={styles.error}>
                {error}
              </p>
            )}
            <button type="submit" className={styles.primary}>
              {sending ? "Sending…" : labels[action.type].submit}
            </button>
          </fieldset>
        </form>
      )}
    </dialog>
  );
}
