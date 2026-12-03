# Test & verification results (bundle build, 2 December 2026)

All checks were run on this bundle's own files, except the backend API tests, which ran against the running preview app at `localhost:8001`.

| Check | Command | Result |
|---|---|---|
| Python dependencies install | `pip install --dry-run -r backend/requirements.txt --extra-index-url https://d33sy5i8bnduwe.cloudfront.net/simple/` in a **fresh** Python 3.11 venv | ✅ All packages resolve, `emergentintegrations==0.2.2` included |
| Backend starts from the bundle | `cd backend && uvicorn server:app --port 8765`, using an empty test database and only the 3 required settings | ✅ Up in 2 s. `GET /api/clerk/config` → 200 `{"enabled": false}`. The first start built "Northwind Group (sample)" with **50,030 rows** (status ready) in under 30 s. `GET /api/dashboard` → 503 "Clerk is not configured", as expected without Clerk keys |
| Frontend dependencies install | `cd frontend && yarn install --frozen-lockfile` | ✅ Done in 33 s |
| TypeScript type check | `yarn typecheck` (`tsc -b --noEmit`) | ✅ 0 errors |
| Lint | `yarn lint` (oxlint) | ✅ 0 errors, 5 warnings |
| Production build | `yarn build` (Vite) | ✅ Built in about 3 s. Vite warns that one chunk is over 500 kB |
| Backend API tests | `cd backend && SPENDLENS_TEST_TOKEN=<admin Clerk session token> pytest tests` | ⚠️ **5 passed, 1 failed** (details below) |

## Backend API tests (`backend/tests/`)
| Test | Result |
|---|---|
| `test_tscheck_cors_no_credentials`: no `Access-Control-Allow-Credentials` header is sent to a foreign origin | ✅ |
| `test_tscheck_formula_injection_export`, CSV: cells starting with `= + - @` are neutralised | ✅ |
| `test_tscheck_formula_injection_export`, XLSX: the same for the Excel workbook | ✅ |
| `test_tscheck_y_ingest_rate_limit`: a third simultaneous import is rejected (429) | ✅ |
| `test_tscheck_y_ingest_rate_limit`: the import rate limit returns 429 with `Retry-After` | ✅ |
| `test_tscheck_z_ai_rate_limit`: the AI limit kicks in after 15 calls per minute | ❌ The first AI call returned **503**, so the test never reached the limit check |

**Why the AI test fails:** this failure was not caused by the bundle. Calling the AI directly gives the upstream error `not_found_error: model: claude-sonnet-4-5-20250929`. That Claude model is no longer served. As a result, AI explanations, chat and AI drafts currently return 503 "AI advisor unavailable". All calculated figures still work, and drafts fall back to a draft built from the same facts. **The fix (not applied, because app changes were out of scope) is to update `MODEL` in `backend/lib/llm.py` to a currently served Claude model.**

The older automated UI report is in `test_reports/iteration_1.json`.
