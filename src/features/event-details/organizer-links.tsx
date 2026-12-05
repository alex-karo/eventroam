"use client";

import { useId, useRef } from "react";
import {
  ExternalLink,
  type namedLinks,
} from "@/components/catalog/external-links";
import { Icon } from "@/components/catalog/icons";

type Link = ReturnType<typeof namedLinks>[number];

function isShown(element: HTMLElement) {
  return element.getClientRects().length > 0;
}

export function OrganizerLinks({
  links,
  websiteUrl,
}: Readonly<{ links: Link[]; websiteUrl?: string }>) {
  const panelId = useId();
  const panel = useRef<HTMLDivElement>(null);
  const iconFor = (link: Link) =>
    link.kind === "official_site" && link.url !== websiteUrl
      ? "info"
      : undefined;

  const items = links.map((link, index) => ({
    link,
    // Leave room for More until all links fit in the row.
    slotLimit: Math.min(links.length, index + 2),
  }));

  return (
    <nav
      className="edition-channels"
      aria-label="Organizer links"
      onBlur={({ currentTarget, relatedTarget, target }) => {
        if (relatedTarget && currentTarget.contains(relatedTarget)) {
          return;
        }
        panel.current?.hidePopover?.();
        // Move focus when a different panel width hides the focused control.
        if (!relatedTarget && !isShown(target)) {
          const row = Array.from(
            currentTarget.querySelectorAll<HTMLElement>(
              ".edition-channel-row :is(a, button)",
            ),
          ).filter(isShown);
          const href = target.getAttribute("href");
          const sameLink = href
            ? row.find((item) => item.getAttribute("href") === href)
            : undefined;
          (sameLink ?? row.at(-1))?.focus({ preventScroll: true });
        }
      }}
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
              icon={link.url === websiteUrl ? false : iconFor(link)}
              iconsOnly={link.url !== websiteUrl}
            />
          </span>
        ))}
        {links.length > 2 && (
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
      {links.length > 2 && (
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
                <ExternalLink link={link} icon={iconFor(link)} />
              </div>
            ))}
        </div>
      )}
    </nav>
  );
}
