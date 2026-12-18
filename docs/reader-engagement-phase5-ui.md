# Reader Engagement — Phase 5 UI contract

**Status:** Presentation-layer contract only. This is not an active feature until Phases 1–4 provide reader identity, persistence, moderation, and protected admin APIs.

## Scope and invariants
- Published Blog articles only; Collection pages must never render this component.
- Interactions must not regenerate static pages or write to R2.
- Reader identity must use a separate reader session; never reuse ja_session or alter visitor classification.
- The component is inert unless the page explicitly sets window.JA_READER_ENGAGEMENT_ENABLED = true. Do not set that flag until the backend is deployed and tested.
- Never display fabricated counters, sample comments, or optimistic success states.
- Public output contains only approved comments and public display names; never email addresses or pending/rejected comments.
- Existing Cloudflare admin authentication remains the sole authority for moderation.

## Browser API contract expected by the UI
- GET /api/reader/blogs/:slug/engagement → { likeCount: number, liked: boolean, reader: { authenticated: boolean }, comments: [{ id, displayName, body, createdAt }] }
- POST /api/reader/blogs/:slug/engagement/like → persisted like state/count; requires authenticated reader.
- POST /api/reader/blogs/:slug/engagement/comments with JSON { body } → accepted for moderation; requires authenticated reader.
- All endpoints must validate Origin/CSRF, enforce rate limits, and return bounded JSON errors. Backend must enforce article type/status and approved-only public comment visibility.

## Activation gate
Before enabling the flag, complete Google Identity Services token verification, isolated reader sessions/cookie, D1 schema and uniqueness constraints, moderation authorization, abuse controls, API route tests, and browser tests. Reconcile these endpoint shapes with the final backend contract before activation.
