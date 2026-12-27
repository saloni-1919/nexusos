# NexusOS Known Issues

## Critical
1. **CSRF Protection Missing** — No CSRF tokens implemented yet
2. **Rate Limiting Missing** — No API rate limiting
3. **Email Verification Not Functional** — Tokens generated but no email service
4. **Password Reset Not Functional** — Tokens generated but no email service
5. **MFA Not Functional** — Schema exists but no TOTP implementation

## High
6. **Demo Password Hash** — Pre-computed hash in seed; production must use real hashing
7. **No HTTPS Enforcement** — CORS allows HTTP origins
8. **Missing Row-Level Security** — Tenant isolation relies on query filters, not DB RLS
9. **No Input Sanitization** — Beyond Zod validation, no XSS sanitization on user input
10. **File Upload Security** — No file type verification or size limits

## Medium
11. **Frontend Bundle Size** — 1.3MB JS bundle (chunk size warning)
12. **No Redis** — Sessions stored in DB only, no distributed cache
13. **No Background Jobs** — Workflow executions are synchronous
14. **Missing API Versioning** — REST routes not versioned
15. **No OpenAPI Docs** — REST API undocumented

## Low
16. **Mobile Sidebar** — Could use swipe gestures
17. **Command Palette** — Not fully functional (just navigation)
18. **Notification System** — UI exists but no real-time updates
19. **Dark Mode** — Toggle exists but not fully themed
20. **Accessibility** — Not audited for WCAG compliance
