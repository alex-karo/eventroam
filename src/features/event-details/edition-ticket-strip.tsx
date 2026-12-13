"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { Icon } from "@/components/catalog/icons";
import styles from "./edition-tickets.module.css";

export function EditionTicketStrip({
  children,
  past,
}: Readonly<{ children: ReactNode; past: boolean }>) {
  const listRef = useRef<HTMLUListElement>(null);
  const [canGoBack, setCanGoBack] = useState(false);
  const [canGoForward, setCanGoForward] = useState(false);

  useEffect(() => {
    const list = listRef.current;
    if (!list) {
      return;
    }

    const updateControls = () => {
      const { scrollLeft, scrollWidth, clientWidth } = list;
      setCanGoBack(scrollLeft > 1);
      setCanGoForward(scrollWidth - clientWidth - scrollLeft > 1);
    };

    const observer = new ResizeObserver(updateControls);
    observer.observe(list);
    list.addEventListener("scroll", updateControls);
    return () => {
      observer.disconnect();
      list.removeEventListener("scroll", updateControls);
    };
  }, []);

  function scrollToTicket(direction: "back" | "forward") {
    const list = listRef.current;
    if (!list) {
      return;
    }

    const cards = Array.from(list.children) as HTMLElement[];
    const firstLeft = cards[0].offsetLeft;
    const offsets = cards.map((card) => card.offsetLeft - firstLeft);
    const target =
      direction === "back"
        ? offsets.findLast((offset) => offset < list.scrollLeft - 1)
        : offsets.find((offset) => offset > list.scrollLeft + 1);
    if (target !== undefined) {
      list.scrollTo({ left: target });
    }
  }

  return (
    <>
      <div className={styles.heading}>
        <h2 id="ticket-categories-heading">Ticket categories</h2>
        {(canGoBack || canGoForward) && (
          <div className={styles.controls}>
            <button
              type="button"
              aria-label="Previous ticket"
              aria-controls="ticket-categories"
              aria-disabled={!canGoBack}
              onClick={() => canGoBack && scrollToTicket("back")}
            >
              <Icon name="arrow-left" />
            </button>
            <button
              type="button"
              aria-label="Next ticket"
              aria-controls="ticket-categories"
              aria-disabled={!canGoForward}
              onClick={() => canGoForward && scrollToTicket("forward")}
            >
              <Icon name="arrow-right" />
            </button>
          </div>
        )}
      </div>
      {past && <p>Prices for this edition</p>}
      <ul
        role="list"
        id="ticket-categories"
        className="ticket-categories"
        ref={listRef}
      >
        {children}
      </ul>
    </>
  );
}
