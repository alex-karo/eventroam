# Proxy browser analytics

## Why

Browsers can block direct requests to PostHog. Use Eventroam's public origins to send browser events and load SDK scripts.

## What Changes

Route existing browser analytics through Eventroam's public hosts.

## Requirements

- Public sites can send events and load SDK scripts through their own origin.
- The browser proxy can be enabled separately from Studio's analytics host.

## Acceptance criteria

- The proxy serves SDK scripts and sends browser events to the PostHog EU region.
- The entry page view includes `utm_source` and `utm_medium`.
- A browser sends page leave and Web Vitals events in Basic statistics.
- An uncaught test error produces an exception event only with Allow cookies.
- The browser sends no new events after Disable analytics.
