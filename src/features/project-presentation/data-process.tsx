"use client";

import { useEffect, useRef, useState } from "react";
import styles from "./data-process.module.css";

const steps = [
  {
    title: "Websites",
    start: 0,
    caption: "Organizers publish dates, venues, and ticket prices.",
  },
  {
    title: "Quotes",
    start: 12.65,
    caption: "Agents save a quote for each event detail.",
  },
  {
    title: "Edits",
    start: 16.95,
    caption: "Agents check each proposed edit against its source.",
  },
  {
    title: "Catalog",
    start: 36.6,
    caption: "Approved changes appear in the event listing.",
  },
];

function WebsiteWindow({ x, y }: Readonly<{ x: number; y: number }>) {
  return (
    <g transform={`translate(${x} ${y}) skewY(-12)`} className={styles.paper}>
      <rect width="43" height="32" rx="3" />
      <path d="M1 8h41 M8 16h26 M8 22h15" />
      <circle cx="6" cy="4" r="1" fill="currentColor" stroke="none" />
    </g>
  );
}

function StepPicture({ index }: Readonly<{ index: number }>) {
  return (
    <svg viewBox="0 0 128 90" aria-hidden="true" className={styles.picture}>
      <path d="m6 57 58-27 58 27v7L64 91 6 64Z" fill="var(--tile-side)" />
      <path d="m6 57 58-27 58 27-58 27Z" fill="var(--tile-top)" />
      {index === 0 && (
        <>
          <WebsiteWindow x={63} y={17} />
          <WebsiteWindow x={38} y={28} />
          <WebsiteWindow x={14} y={39} />
        </>
      )}
      {index === 1 && (
        <g transform="translate(36 24) skewY(-12)" className={styles.paper}>
          <path d="M3 0h50q3 0 3 3v32q0 3-3 3H21L9 46v-8H3q-3 0-3-3V3q0-3 3-3Z" />
          <path d="m10 15 3-6m4 6 3-6 M26 13h20 M10 23h34" />
          <path className={styles.highlight} d="M11 29h24" />
        </g>
      )}
      {index === 2 && (
        <g transform="translate(42 18) skewY(-12)" className={styles.paper}>
          <rect width="43" height="48" rx="3" />
          <path d="M8 11h24 M8 19h15" />
          <path className={styles.highlight} d="M8 29h19" />
          <circle cx="41" cy="38" r="12" className={styles.seal} />
          <path d="m35 38 4 4 8-9" stroke="white" />
        </g>
      )}
      {index === 3 && (
        <g transform="translate(36 20) skewY(-12)" className={styles.paper}>
          <rect width="56" height="45" rx="3" />
          <path d="M1 11h54 M9 5V-3 M46 5V-3 M19 21h27 M19 32h20" />
          <path className={styles.highlight} d="M9 21h3 M9 32h3" />
        </g>
      )}
    </svg>
  );
}

function Agent() {
  return (
    <span className={styles.connector} aria-hidden="true">
      <span className={styles.signal} />
      <svg viewBox="0 0 24 24" className={styles.agent}>
        <path d="M12 5v4" stroke="currentColor" strokeWidth="1.5" />
        <circle cx="12" cy="4.5" r="1.6" fill="currentColor" />
        <rect
          x="4"
          y="9"
          width="16"
          height="11"
          rx="3"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.5"
        />
        <path d="M8 14.5h2.5m3 0H16" stroke="currentColor" strokeWidth="2" />
      </svg>
    </span>
  );
}

function startStory(figure: HTMLElement | null) {
  // Wait until the animation end handler is available.
  figure?.setAttribute("data-ready", "");
}

export function DataProcess() {
  const [current, setCurrent] = useState(0);
  const [playback, setPlayback] = useState<"playing" | "paused" | "video">(
    "playing",
  );
  const watching = playback === "video";
  const paused = playback === "paused";
  const video = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    video.current?.focus({ preventScroll: true });
  }, [watching]);

  return (
    <>
      <div className={styles.player}>
        {watching ? (
          <video
            ref={video}
            src="/querydock.mp4"
            aria-label="How QueryDock, a fictional conference, gets into the Eventroam catalog"
            width="1920"
            height="1080"
            autoPlay
            controls
            playsInline
            onTimeUpdate={(event) => {
              const time = event.currentTarget.currentTime;
              setCurrent(steps.findLastIndex((step) => time >= step.start));
            }}
          >
            <track
              kind="captions"
              src="/querydock.en.vtt"
              srcLang="en"
              label="English"
            />
          </video>
        ) : (
          <button
            type="button"
            className={styles.cover}
            onClick={() => {
              setCurrent(0);
              setPlayback("video");
            }}
          >
            <span className={styles.title}>
              From website
              <br />
              to catalog
            </span>
            <span>A conference example</span>
            <span className={styles.watch}>
              <svg
                width="16"
                height="16"
                viewBox="0 0 24 24"
                fill="currentColor"
                aria-hidden="true"
              >
                <path d="M5 3v18l16-9Z" />
              </svg>
              Watch video <span>0:45</span>
            </span>
          </button>
        )}
      </div>
      <figure
        ref={startStory}
        className={styles.figure}
        data-playback={playback}
      >
        <figcaption className={styles.header}>
          <h2>How it works</h2>
          {!watching && (
            <button
              type="button"
              className={styles.playback}
              aria-label={paused ? "Play story" : "Pause story"}
              onClick={() => setPlayback(paused ? "playing" : "paused")}
            >
              <svg
                width="20"
                height="20"
                viewBox="0 0 24 24"
                fill="currentColor"
                aria-hidden="true"
              >
                <path
                  d={paused ? "M7 4v16l13-8Z" : "M6 4h4v16H6z M14 4h4v16h-4z"}
                />
              </svg>
            </button>
          )}
        </figcaption>
        <ol className={styles.flow} role="list">
          {steps.map((step, index) => (
            <li key={step.title} className={styles.step}>
              <button
                type="button"
                className={styles.choice}
                aria-current={index === current ? "step" : undefined}
                aria-controls="process-caption"
                onClick={() => {
                  setCurrent(index);
                  if (video.current) {
                    video.current.currentTime = step.start;
                  } else {
                    setPlayback("paused");
                  }
                }}
                onAnimationEnd={(event) => {
                  if (
                    event.target === event.currentTarget &&
                    playback === "playing" &&
                    index === current
                  ) {
                    setCurrent((index + 1) % steps.length);
                  }
                }}
              >
                <StepPicture index={index} />
                <span>{step.title}</span>
              </button>
              {index < steps.length - 1 && <Agent />}
            </li>
          ))}
        </ol>
        <p
          className={styles.caption}
          id="process-caption"
          aria-live={paused ? "polite" : "off"}
        >
          <span className={styles.count} aria-hidden="true">
            {current + 1} / {steps.length}
          </span>
          {steps[current].caption}
        </p>
      </figure>
    </>
  );
}
