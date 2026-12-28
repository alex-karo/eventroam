"use client";

import { FeedbackButton } from "@/components/site/feedback";
import Link from "next/link";
import { useEffect, useId, useRef, useState } from "react";
import { Icon } from "@/components/catalog/icons";
import { byCountryPath } from "@/site/site";
import styles from "./site-menu.module.css";

export function SiteMenu({ apexHref }: Readonly<{ apexHref: string }>) {
  const [open, setOpen] = useState(false);
  const menuId = useId();
  const menu = useRef<HTMLDivElement>(null);
  const toggle = useRef<HTMLButtonElement>(null);
  const links = useRef<HTMLElement>(null);

  useEffect(() => {
    if (!open) {
      return;
    }
    links.current?.querySelector<HTMLElement>("button, a[href]")?.focus();
    function dismissOutside(event: PointerEvent) {
      if (
        event.target instanceof Node &&
        !menu.current?.contains(event.target)
      ) {
        setOpen(false);
      }
    }
    document.addEventListener("pointerdown", dismissOutside);
    return () => document.removeEventListener("pointerdown", dismissOutside);
  }, [open]);

  function closeMenu() {
    setOpen(false);
    toggle.current?.focus();
  }
  return (
    <div
      className={styles.menu}
      ref={menu}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) {
          setOpen(false);
        }
      }}
      onKeyDown={(event) => {
        if (open && event.key === "Escape") {
          event.preventDefault();
          closeMenu();
        }
      }}
    >
      <button
        ref={toggle}
        className={styles.toggle}
        type="button"
        aria-label="Site menu"
        aria-expanded={open}
        aria-controls={menuId}
        onClick={() => setOpen(!open)}
      >
        <Icon name="menu" />
      </button>
      <nav
        ref={links}
        className={styles.links}
        id={menuId}
        aria-label="Site links"
        hidden={!open}
      >
        <FeedbackButton type="suggestion" onOpen={closeMenu} />
        <FeedbackButton type="feedback" onOpen={closeMenu} />
        <Link href={byCountryPath} prefetch={false} onClick={closeMenu}>
          Browse by country
        </Link>
        <a href={apexHref}>About project</a>
        <Link href="/privacy" prefetch={false}>
          Privacy policy
        </Link>
      </nav>
    </div>
  );
}
