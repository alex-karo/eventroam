"use client";

import { useId, useRef, type FocusEventHandler } from "react";
import { ExternalLink } from "@/components/catalog/external-links";
import { Icon } from "@/components/catalog/icons";
import type { OrganizerLink } from "./edition-links";
import styles from "./organizer-links.module.css";

function isShown(element: HTMLElement) {
  return element.getClientRects().length > 0;
}

function restoreRowFocus(nav: HTMLElement, previous: HTMLElement) {
  const row = Array.from(
    nav.querySelectorAll<HTMLElement>(".edition-channel-row :is(a, button)"),
  ).filter(isShown);
  const href = previous.getAttribute("href");
  const sameLink = row.find(
    (item) => href && item.getAttribute("href") === href,
  );
  (sameLink ?? row.at(-1))?.focus({ preventScroll: true });
}

export function OrganizerLinks({
  links,
}: Readonly<{ links: OrganizerLink[] }>) {
  const panelId = useId();
  const panel = useRef<HTMLDivElement>(null);
  const canOverflow = links.length > 2;

  const handleBlur: FocusEventHandler<HTMLElement> = ({
    currentTarget,
    relatedTarget,
    target,
  }) => {
    if (relatedTarget && currentTarget.contains(relatedTarget)) {
      return;
    }
    panel.current?.hidePopover?.();
    // Move focus when a different panel width hides the focused control.
    if (!relatedTarget && !isShown(target)) {
      restoreRowFocus(currentTarget, target);
    }
  };

  const items = links.map((link, index) => ({
    link,
    // Leave room for More until all links fit in the row.
    slotLimit: Math.min(links.length, index + 2),
  }));

  return (
    <nav
      className={`edition-channels ${styles.channels}`}
      aria-label="Organizer links"
      onBlur={handleBlur}
    >
      <div className="edition-channel-row">
        {items.map(({ link, slotLimit }) => (
          <span
            key={link.url}
            className="edition-channel-item"
            style={
              {
                "--row-display": `var(--organizer-row-${slotLimit}, none)`,
              } as React.CSSProperties
            }
          >
            <ExternalLink
              link={link}
              icon={link.icon ?? undefined}
              appearance={link.icon ? "icon" : "label"}
            />
          </span>
        ))}
        {canOverflow && (
          <button
            type="button"
            className="external-link edition-channel-more"
            style={
              {
                "--menu-display": `var(--organizer-menu-${links.length}, flex)`,
              } as React.CSSProperties
            }
            aria-label="More organizer links"
            popoverTarget={panelId}
            onClick={(event) => {
              // Some browsers do not focus buttons on pointer activation.
              event.currentTarget.focus({ preventScroll: true });
            }}
          >
            <Icon name="ellipsis" />
          </button>
        )}
      </div>
      {canOverflow && (
        <div
          ref={panel}
          id={panelId}
          className="edition-channel-panel"
          popover="auto"
          onToggle={({ currentTarget, newState }) => {
            if (newState === "open") {
              Array.from(currentTarget.querySelectorAll("a"))
                .find(isShown)
                ?.focus({ preventScroll: true });
            }
          }}
        >
          {items
            .filter(({ slotLimit }) => slotLimit > 2)
            .map(({ link, slotLimit }) => (
              <div
                key={link.url}
                style={{ display: `var(--organizer-menu-${slotLimit}, block)` }}
              >
                <ExternalLink link={link} icon={link.icon ?? undefined} />
              </div>
            ))}
        </div>
      )}
    </nav>
  );
}
