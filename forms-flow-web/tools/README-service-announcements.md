# FOI FLOW service announcements

## Purpose and scope

Service announcements communicate maintenance, outages, degraded service, release information and restoration notices within FOI FLOW. They are separate from request-specific notifications. The shared banner is mounted outside the authenticated routing subtree and is supported on the home/sign-in screen, `/foi` routes (including IAO, Ministry and Admin pages) and `/foidocument` routes. The public request webform and separate document reviewer application are not in scope.

## Delivery paths

| | Administrative | Emergency |
| --- | --- | --- |
| Ownership | FOI Admin | Authorized DevOps operators |
| Storage | PostgreSQL | Dedicated OpenShift ConfigMap |
| Read endpoint | `GET /api/announcements/active` (authenticated) | `GET /operational/announcements.json` (static, no application authentication) |
| Management | `/foi/admin/announcements` | Offline JSON builder and approved operational publishing procedure |
| Dependency | FOI API, database and valid session | Frontend/ingress and projected ConfigMap |

Emergency notices have source priority. Within each source, critical notices precede warnings, information and restoration notices; publication time breaks ties.

Each notice has its own title row. The first notice opens by default. Other notices start with their titles and severity icons visible. Select a title or focus it and press Enter or Space to show or hide the message, update time and link together. Several notices can be open at once. A manual choice follows that notice through polling and reordering while the banner remains mounted. An untouched notice opens if it moves into first place. A new admin version or a change to an individual emergency notice resets that notice to its default. Reloading the page resets all choices.

Both feeds are independently refreshed, normally every 60 seconds in deployed environments. Failed requests back off and do not invalidate the other feed. Previously confirmed content is retained only until its expiry or five minutes without successful confirmation, whichever comes first. An explicit empty valid feed clears that source. Admin content also clears on authorization failure or session change.

The emergency path is designed to work during API/database/authentication disruption if the frontend shell can still load. It does not replace an independent status page for complete frontend, ingress or cluster outages. Emergency messages must be safe to disclose without application authentication: never include personal information, credentials, case details or restricted incident information.

## Administrative workflow

Navigate to Admin Dashboard > Service Announcements using an authorized FOI Admin account. Create a draft or review and publish a new notice; select severity, optional HTTPS link and immediate or scheduled publication window. Templates are starting points and their placeholders must be replaced before publishing. Times are shown in Pacific Time (`America/Vancouver`) and stored in UTC. Immediate publication with a preset duration starts at server confirmation. Scheduled starts must be future dates when publishing.

The table supports status/severity filters, title/message search, sorting, counts and pagination. Active or scheduled publications can be edited or withdrawn after confirmation. Expired or withdrawn notices are read-only and may be duplicated into a new draft. Drafts retain their proposed dates until publication is reviewed. Publication windows are start-inclusive and expiry-exclusive.

The announcement version is per record. Mutations use the expected version and transactional history; stale edits return HTTP 409. The editor can retrieve the latest revision while retaining unsaved content. The history view includes the verified actor, action, time and snapshot. A direct create-and-publish operation records create and publish revisions in one transaction. The delivery check is an on-demand observation from one browser, not an infrastructure-wide health check.

## API and persistence

Administrative management routes require the exact `FOI Admin` group, enforced using verified JWT claims on the server. The active feed is available to eligible IAO, Ministry, Processing and FOI Admin groups; it omits audit identities. The client-side group check is not the authorization boundary.

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/api/announcements/active` | Active display records |
| GET, POST | `/api/foiadmin/announcements` | Filtered/paginated list; draft or direct publication |
| GET, PUT | `/api/foiadmin/announcements/{id}` | Retrieve or edit a record |
| POST | `/api/foiadmin/announcements/{id}/publish` | Publish an existing draft |
| POST | `/api/foiadmin/announcements/{id}/withdraw` | Withdraw a published record |
| GET | `/api/foiadmin/announcements/{id}/history` | Administrative revision history |

Migration `59ba87a35ce7_foi_announcements.py` creates `FOIAnnouncements` and `FOIAnnouncementHistory`, with a publication-window index, constraints and revision history. Its parent after synchronization with DEV on December 10, 2026 is `e4a8b2c71d60`. Recheck the graph before merging if DEV advances. The migration was tested in disposable databases; do not downgrade a shared database casually, because the downgrade drops both announcement tables and their history. Deploy the migration and updated API before the updated frontend, using the established release process.

## Emergency JSON contract and offline builder

The initial feed for a newly provisioned environment is:

```json
{
  "schemaVersion": 1,
  "revision": 0,
  "announcements": []
}
```

Each notice contains `id`, `title`, `message`, `severity`, `startsAt`, and `expiresAt`. Optional `linkText` and `linkUrl` must be supplied together. The feed supports up to ten notices, unique nonblank IDs (up to 100 characters), nonblank titles (up to 120), messages (up to 1,000), `info`, `warning`, `critical` or `success` severity, and timezone-qualified timestamps with expiry after start. Link text is limited to 120 characters and URLs to 2,048; the link must be an absolute HTTPS URL with a DNS hostname and no credentials. Use approved destinations only.

The emergency revision applies to the whole snapshot, not each notice. Increment it for every content change, including a clear. A running browser rejects lower revisions and different content at the same revision. Revision checks are not a replacement for Kubernetes concurrency controls or durable recovery records. Never reset the counter to clear a feed or blindly restore older JSON.

Open `emergency-announcement-editor.html` from this directory in a browser. Import the current environment's JSON, set the environment label, compose and preview changes, then export the complete proposed snapshot. The editor does not connect to OpenShift or publish. Re-read the live base and use the approved resourceVersion-checked publishing procedure. Keep the tool accessible independently of FOI FLOW. The DevOps ticket contains the separate infrastructure handoff, proposed manifests, publication/verification utility and operational runbook; those require DevOps review and integration.

Proposed ConfigMap name: `forms-flow-web-announcements`; key: `announcements.json`; directory mount: `/usr/share/nginx/html/operational/`. No `subPath`. The exact Nginx endpoint serves JSON with no-store and security headers, returns 404 for a missing file instead of SPA HTML, and tolerates absence of the ConfigMap on the client. An initial infrastructure rollout is needed to add the mount. Once configured, content-only updates should not restart pods. Actual projection timing, multi-replica delivery, Argo CD preservation, permissions and recovery must be verified in DEV before promotion.

## Local development and tests

Production builds always select the deployed API and same-origin emergency endpoint; the localhost demo flag cannot override this. The opt-in local demo (`REACT_APP_FOI_ANNOUNCEMENT_POC=true` in development on localhost/127.0.0.1) uses separate loopback ports 4179 (emergency JSON) and 4180 (disposable admin API). The Admin UI displays a local development warning only in this mode. The synthetic API and emergency server must be run separately for demo use; do not point a demo at a shared database. The rest of the local FOI application can still connect to its normal configured services: use approved test accounts and synthetic request data only. No secrets should be checked into the repository.

From `forms-flow-web`, run the static builder parity and CSP hash check (no dynamic code execution). The shared validators are exercised by the focused React tests and browser smoke testing. After changing the embedded script or stylesheet, recalculate its exact SHA-256 base64 CSP hash using LF-normalized content and review the updated standalone file:

```powershell
node .\tools\verify-emergency-announcement-builder.cjs
```

Run the focused React suite using the existing installed dependencies. The local isolated Jest setup avoids unrelated legacy Enzyme initialization; it does not modify dependencies or the global test setup.

```powershell
$jestDom = (node -p "require.resolve('@testing-library/jest-dom')").Trim()
if ($LASTEXITCODE -ne 0) { throw 'Cannot resolve Jest setup' }
$dir = 'src/components/FOI/Announcements'
$tests = @(
    "$dir/AnnouncementBanner.test.js", "$dir/EmergencyAnnouncementFeed.test.js",
    "$dir/AnnouncementPreview.test.js", "$dir/adminAnnouncementFeed.test.js",
    "$dir/useAdminAnnouncements.test.js", "$dir/emergencyBoundary.test.js",
    "$dir/AnnouncementErrorBoundary.test.jsx",
    'src/components/FOI/Admin/Announcements/announcementAdminUtils.test.js',
    'src/components/FOI/Admin/Announcements/AnnouncementAdmin.test.js',
    'src/components/FOI/Admin/Announcements/AnnouncementDeliveryStatus.test.js',
    'src/apiManager/services/FOI/foiAnnouncementServices.test.js',
    'src/apiManager/services/FOI/foiAnnouncementLocalServices.test.js',
    'src/constants/FOI/announcementConfig.test.js'
)
& node '.\node_modules\react-scripts\bin\react-scripts.js' test --watchAll=false --runInBand --runTestsByPath @tests --setupFilesAfterEnv $jestDom
if ($LASTEXITCODE -ne 0) { throw 'Announcement tests failed' }
```

Backend tests are in `request-management-api/tests/services/test_announcementservice.py`, `tests/restapi/test_foiannouncement_api.py`, and `tests/restapi/test_foiannouncement_integration.py` (relative to `request-management-api` for the latter two). Use the existing guarded test configuration and disposable PostgreSQL/Redis peers for full-application integration. Do not run migration tests against an existing environment. Cryptographic JWT testing with a local OIDC server is separate from full-app synthetic JWT test mode.

### Local validation record (December 10, 2026)

Before DEV synchronization: 138 frontend, 48 focused backend, 6 PostgreSQL, 12 signed-JWT, and 11 full-app/startup test executions passed (215 total); offline builder parity and local production/Nginx runtime checks passed. Production compilation accepted existing warnings. After synchronization to `7bc993540` and updating the announcement migration parent, all 11 full-app/startup checks passed again (33 warnings). These are targeted checks, not evidence that the entire repository test suite or live environment passed. The standalone DevOps utility has a separate mocked-I/O test suite and has not been exercised against OpenShift.

## Browser and deployed-environment acceptance checklist

Use synthetic content and approved DEV/test records. Record the environment, build, expected result and actual result; do not mark unexecuted checks as passed.

- [ ] Create and save a draft, preview, immediate publish, schedule, edit, withdraw, expire and duplicate; verify history and UTC/PT times. Verify unsaved changes are retained or explicitly discarded, and two tabs cannot silently overwrite each other's revisions.
- [ ] Verify Admin and non-Admin access with real deployed identities; administrative feed is visible to eligible readers, not anonymous or unauthorized sessions.
- [ ] Publish both sources. Verify emergency priority, severity labels and links opening in a new tab. Clear using a higher revision and verify no residual banner space.
- [ ] Collapse a single notice and check the title stays visible while the message, time and link disappear. Expand a second notice independently. Check an unchanged poll, a new priority notice, a revised primary notice and expiry while the other notice is collapsed.
- [ ] With an active banner, navigate the IAO/Ministry queues, request detail tabs, Admin pages, and FOI attachment viewer. Verify navigation, scrolling, fixed headers, modals and bottom actions. Use synthetic unsaved form content and confirm banner refresh does not erase it. Do not save unrelated request changes.
- [ ] Check keyboard-only operation, visible focus, confirmation/cancel focus return, screen-reader status changes and 125%, 150%, 200% zoom; verify long text and multiple notices remain readable. No claim of full accessibility conformance is made from unit tests alone.
- [ ] Simulate each feed failing independently in an approved isolated environment. Verify stale/expiry behavior and recovery; confirm production never uses local demo ports or shows the local-development warning.
- [ ] After DevOps integration, verify the same-origin emergency endpoint without a token, cache headers, all replicas, revision propagation without pod restarts, Argo CD sync preservation, least-privilege publishing, safe clear and recovery. Do not intentionally disrupt shared environments outside an approved test plan.

The application PR and infrastructure review can proceed in parallel. Final acceptance of the complete dual-feed feature requires deployed-environment QA.
