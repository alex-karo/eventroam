"use client";

import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import {
  ExternalLink,
  type namedLinks,
} from "@/components/catalog/external-links";
import { Icon } from "@/components/catalog/icons";

type Link = ReturnType<typeof namedLinks>[number];

export function OrganizerLinks({
  links,
  websiteUrl,
}: Readonly<{ links: Link[]; websiteUrl?: string }>) {
  const panelId = useId();
  const nav = useRef<HTMLElement>(null);
  const row = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const nextFocus = useRef<HTMLElement | null>(null);
  const [visibleCount, setVisibleCount] = useState(links.length);
  const [open, setOpen] = useState(false);
  const hasOverflow = visibleCount < links.length;

  useLayoutEffect(() => {
    const strip = row.current;
    const more = trigger.current;
    if (!strip || !more || typeof ResizeObserver === "undefined") {
      return;
    }
    const items = Array.from(
      strip.querySelectorAll<HTMLElement>(".edition-channel-item"),
    );
    const labels = items.map((item) => item.querySelector("a > span"));
    const fit = () => {
      const capacity = strip.getBoundingClientRect().width;
      const minimum = Number.parseFloat(getComputedStyle(more).minWidth);
      const widths = labels.map((label) =>
        Math.max(minimum, label?.getBoundingClientRect().width ?? 0),
      );
      const fullWidth = widths.reduce((total, width) => total + width, 0);
      const room = capacity - minimum;
      let count = links.length;
      if (fullWidth > capacity) {
        count = 0;
        let used = 0;
        for (const width of widths) {
          if (used + width > room) {
            break;
          }
          used += width;
          count++;
        }
      }
      const active = document.activeElement;
      const focusedIndex = items.findIndex((item) => item.contains(active));
      if (focusedIndex >= count) {
        nextFocus.current = more;
      } else if (
        active instanceof HTMLAnchorElement &&
        panel.current?.contains(active)
      ) {
        const index = links.findIndex(
          (link) => link.url === active.getAttribute("href"),
        );
        if (index >= 0 && index < count) {
          nextFocus.current = items[index].querySelector("a");
          setOpen(false);
        }
      } else if (count === links.length && active === more) {
        nextFocus.current =
          strip.querySelector(".edition-channel-item[data-outside-row] a") ??
          items.at(-1)?.querySelector("a") ??
          null;
      }
      if (count === links.length) {
        setOpen(false);
      }
      setVisibleCount(count);
    };
    fit();
    const observer = new ResizeObserver(fit);
    for (const element of [strip, more, ...labels]) {
      if (element) {
        observer.observe(element);
      }
    }
    return () => observer.disconnect();
  }, [links]);

  useLayoutEffect(() => {
    nextFocus.current?.focus();
    nextFocus.current = null;
  }, [visibleCount]);

  useLayoutEffect(() => {
    if (open) {
      panel.current?.querySelector("a")?.focus();
    }
  }, [open]);

  useEffect(() => {
    if (!open) {
      return;
    }
    const dismissOutside = (event: PointerEvent) => {
      if (
        event.target instanceof Node &&
        !nav.current?.contains(event.target)
      ) {
        setOpen(false);
      }
    };
    document.addEventListener("pointerdown", dismissOutside);
    return () => document.removeEventListener("pointerdown", dismissOutside);
  }, [open]);

  const iconFor = (link: Link) =>
    link.kind === "official_site" && link.url !== websiteUrl
      ? "info"
      : undefined;

  return (
    <nav
      ref={nav}
      className="edition-channels"
      aria-label="Organizer links"
      onBlur={(event) => {
        if (
          event.relatedTarget &&
          !event.currentTarget.contains(event.relatedTarget)
        ) {
          setOpen(false);
        }
      }}
      onKeyDown={(event) => {
        if (open && event.key === "Escape") {
          event.preventDefault();
          event.stopPropagation();
          setOpen(false);
          trigger.current?.focus();
        }
      }}
    >
      <div ref={row} className="edition-channel-row">
        {links.map((link, index) => (
          <span
            key={link.url}
            className="edition-channel-item"
            data-outside-row={index >= visibleCount ? "" : undefined}
            inert={index >= visibleCount}
          >
            <ExternalLink
              link={link}
              icon={link.url === websiteUrl ? false : iconFor(link)}
              iconsOnly={link.url !== websiteUrl}
            />
          </span>
        ))}
        <button
          ref={trigger}
          type="button"
          className="external-link edition-channel-more"
          data-outside-row={!hasOverflow ? "" : undefined}
          inert={!hasOverflow}
          aria-label="More organizer links"
          aria-expanded={open && hasOverflow}
          aria-controls={panelId}
          onClick={() => setOpen(!open)}
        >
          <Icon name="ellipsis" />
        </button>
      </div>
      <div
        ref={panel}
        id={panelId}
        className="edition-channel-panel"
        hidden={!open || !hasOverflow}
      >
        {open &&
          links
            .slice(visibleCount)
            .map((link) => (
              <ExternalLink key={link.url} link={link} icon={iconFor(link)} />
            ))}
      </div>
    </nav>
  );
}
