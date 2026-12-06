# Behaviour table

Every row has a definite pass/fail and names the automated test that proves it.
A row marked **GAP** has no test yet and the behaviour is not guaranteed.

| # | Behaviour | Expected | Test |
|---|---|---|---|
| 1 | Draft submitted | Stored as `pending`, bound to SHA-256 of recipient+subject+body | `store` › creates a pending request bound to the content hash |
| 2 | Draft edited after approval | Not approved: `assertApproved` throws | `client` › refuses a draft edited after approval |
| 3 | Recipient changed after approval | Not approved: `assertApproved` throws | `client` › refuses a draft edited after approval |
| 4 | Request expires unanswered | Status `expired`; can't be approved later (409) | `store` › expires overdue…; `inbox` › returns 409 when no longer pending |
| 5 | Second reviewer decides after the first | Refused (409); first decision stands | `store` › records who decided and refuses a second decision |
| 6 | Reviewer without a valid login | 401, sees nothing | `inbox` › requires a reviewer login |
| 7 | Workflow with missing/wrong token | 401 | `api` › rejects missing or wrong tokens |
| 8 | Workflow reads another workflow's request | 404 | `api` › creates a request, notifies once, and lets only its workflow read it |
| 9 | Rejection | Workflow gets `approved:false`, reason recorded, `assertApproved` throws | `client` › reports a rejection; `inbox` › rejects with a reason |
| 10 | Who and when recorded | `decided_by` = reviewer name, `decided_at` set | `inbox` › approves and records the reviewer |
| 11 | Draft contains HTML/script | Shown escaped, never run | `inbox` › lists pending requests and escapes the draft |
| 12 | Approve click from another site / hidden frame | Refused (CSRF check) / page can't be framed | `inbox` › forbids framing of inbox pages; `inbox` › refuses an approve click coming from another site |
| 13 | Slack down or not configured | Request still created | `api` › still creates the request when notification fails; `slack` tests |
| 14 | Recipient text tries Slack mentions/links | Escaped in Slack message | `slack` › escapes Slack control characters… |
| 15 | Superseding another workflow's / unknown / decided request | Refused (409) | `api` › refuses to supersede… |
| 16 | Network blip or 5xx while waiting | Agent keeps waiting | `client` › keeps waiting through network errors and 5xx |
| 17 | Agent restarts while waiting | Can resume by id | `client` › can resume waiting on an existing request by id |
| 18 | Retry can't trigger the action twice | An approval can be spent once (`consumeApproval`); a crash between spending and sending means request a new one (delivery is the workflow's job) | `store` › consumes an approval exactly once; `client` › allows exactly one send per approval; `api` › consumes once… |
| 19 | Approval used long after it was given | Refused after 24 h by default (`maxAgeSeconds`) | `store` › refuses a stale approval |
| 20 | First approval from a teammate in < 5 min via README | Yes | **Manual**: measure with a real developer (see MEMO.md) |
