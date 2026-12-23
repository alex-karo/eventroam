# Design

## TL;DR

Use a native dialog for all three actions. The project footer offers general feedback. The catalog menu offers feedback and suggestions. Detail pages also offer corrections. Use the existing feedback table and the owner's read-only query tool.

## Contracts

Proposed JSON body for `POST /api/feedback`.

```ts
type Submission = { id: string; email?: string; website?: string } & (
  | { type: "feedback"; message: string }
  | { type: "suggestion"; eventName: string; sourceUrl: string; message?: string }
  | { type: "correction"; path: string; message: string; sourceUrl?: string }
)
```

Return 204 after storage. Use 4xx for rejected requests and 503 for unavailable storage.

## Key decisions

- Pause writes while the backup marker exists. The web service resumes reads during the upload.
- Check host and origin. Caddy supplies the visitor address for feedback. It accepts a visitor header only from Cloudflare. Limit request bytes and request frequency in the web process. Reject a filled bot field. Do not fetch links.
- Resolve the correction path in the write transaction with `resolvePublicPath`. Reject unpublished and wrong-site targets. Keep all other public connections read-only.
- Reuse the submission ID for a retry of the same draft. Use a new ID after an edit. Use the existing primary key to prevent duplicate rows.
- Keep form data out of analytics and application logs. Explain operator access, optional email and retention on the privacy page.
