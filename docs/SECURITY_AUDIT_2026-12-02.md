# Security audit of the live app (2 December 2026)

**Verdict: conditional pass, needs attention.** Nothing critical or high-risk was found. The audit was read-only and covered the whole source code, including the deployed sign-in, roles and Razorpay billing.

## Passed
- **Payments:** no way to skip paying, reuse a payment, change the amount, reuse another person's order, or race two confirmations. The app checks Razorpay's signature, then fetches the payment from Razorpay and confirms the order and amount match. Marking an order paid happens only once.
- **Access:** members can't reach other people's data or admin-only actions (People & Roles, deleting datasets, clearing chat, payments).
- **Other checks:** no database query tampering, no requests to outside servers on an attacker's behalf, no redirects to outside sites, no harmful spreadsheet formulas in CSV or XLSX exports, and per-person usage limits.
- **Offline data:** saved offline copies of spend data are wiped when the signed-in person changes.

## Open findings
| ID | Severity | Finding | Fix |
|---|---|---|---|
| SEC-001 | Medium | Text a person types (recommendation title, vendor name, reviewer name) goes into the PDF builder unescaped (`backend/lib/reports.py`). Characters like `<` crash the PDF, so `report.pdf` fails for the whole workspace. | Escape all such text before it goes into the PDF. |
| SEC-002 | Medium | A preview test-account password sat in a downloadable zip. **It is not in this repository;** `backend/tests/clerk_tokens.py` here reads it from `CLERK_TEST_PASSWORD`. The live site uses separate sign-in accounts. | Remove the zip's copy and change the test accounts' passwords. |
| P3 | Low | The sign-in token check covers expiry and signature but not who issued the token or which site it was for (`backend/clerk_auth.py`). | Also check the issuer and the allowed site. |
| P3 | Low | Changes can also be authorised by the `__session` browser cookie, not only the sign-in token. This is safe only if the cookie blocks cross-site use. | Require the sign-in token for every change. |
| P3 | Low | `CORS_ORIGINS` defaults to `*`, though cookies aren't shared cross-site. | Allow only the app's own address in production. |
| P3 | Low | No browser protection headers (CSP, HSTS, nosniff, frame-ancestors). | Add the headers. |
| P3 | Low | AI chat streaming has no time limit (`backend/lib/llm.py`). | Wrap the stream in a time limit. |

The earlier audit summary is `docs/Security_Audit_Summary.md`.
