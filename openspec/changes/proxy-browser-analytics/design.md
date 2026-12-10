## TL;DR

- Caddy serves `/eventroam-insights/` on each existing public origin. It sends SDK scripts and project config to PostHog EU assets. It sends browser events and flags requests to PostHog EU ingestion.
- An optional Compose build input selects the browser host. Studio keeps its direct PostHog host.
- The browser sets the PostHog EU dashboard URL when the ingestion host is a relative path. The proxy uses the existing rules for campaigns, page exits, Web Vitals, error reports, and consent.

Cloudflare can use the current DNS records. The proxy removes site cookies and prevents upstream responses from setting cookies. Caddy uses the Cloudflare client IP header only for connections from Cloudflare IP ranges. The route bypasses the website service and keeps Studio outside its scope.
