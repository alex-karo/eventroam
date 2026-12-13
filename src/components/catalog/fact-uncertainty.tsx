"use client";

import { useState } from "react";
import { Icon } from "./icons";

const indicators = {
  date: { label: "Tentative dates", icon: "calendar-question" },
  location: { label: "Approximate location", icon: "place-approximate" },
};

export function FactUncertainty({
  kind,
}: Readonly<{ kind: keyof typeof indicators }>) {
  const { label, icon } = indicators[kind];
  const [shown, setShown] = useState(false);

  return (
    <button
      type="button"
      className="fact-uncertainty"
      aria-label={label}
      onPointerEnter={({ pointerType }) => {
        if (pointerType === "mouse") {
          setShown(true);
        }
      }}
      onPointerLeave={({ pointerType, currentTarget }) => {
        if (
          pointerType === "mouse" &&
          !currentTarget.matches(":focus-visible")
        ) {
          setShown(false);
        }
      }}
      onFocus={() => setShown(true)}
      onBlur={() => setShown(false)}
      onClick={({ currentTarget }) => {
        currentTarget.focus({ preventScroll: true });
        setShown(true);
      }}
      onKeyDown={(event) => {
        if (event.key === "Escape" && shown) {
          event.preventDefault();
          setShown(false);
        }
      }}
    >
      <Icon name={icon} />
      {shown && <span aria-hidden="true">{label}</span>}
    </button>
  );
}
