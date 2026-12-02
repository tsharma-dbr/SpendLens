# SpendLens — Security Audit Summary

**Result:** Conditional pass. Both medium findings are fixed, and the fixes were verified by 6 of 6 automated checks.

| ID | Severity | Finding | Fix |
|---|---|---|---|
| SEC-001 | Medium | Spreadsheet formula injection via CSV/XLSX exports of uploaded text | Cells starting with `= + - @` (or tab/CR) are prefixed with `'` and written as text (`backend/lib/safety.py`) |
| SEC-002 | Medium | Unmetered AI calls and heavy imports (cost / denial of service) | Per-IP rate limits: AI 15/min, imports 6 per 10 min; at most 2 concurrent import jobs |
| SEC-003 | Low | CORS sent `allow_credentials` with a wildcard origin | `allow_credentials=False` (the app uses no cookies) |

**Controls already in place:** parameterised MongoDB queries; search input regex-escaped; no raw-HTML rendering of AI text; upload type and size limits; no shell or eval execution; no user-controlled outbound URLs.

**Accepted by design:** no login (single shared demo workspace). For real company data, add sign-in and per-company workspaces.
