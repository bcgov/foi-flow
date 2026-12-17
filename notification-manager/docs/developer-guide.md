# Notification Manager: developer guide

How the service is built, what it reads and writes, how to run, deploy and debug it, and
where it is fragile. For the user-facing behaviour, see the
[product overview](product-overview.md).

## Where it sits

```mermaid
flowchart LR
    subgraph docreviewer["foi-docreviewer workers"]
        D[DedupeServices]
        P[PDFStitchServices]
        Z[ZippingServices]
    end
    R[("Redis stream<br/>FOINOTIFICATION")]
    NM["notification-manager<br/>(this service)"]
    KC["Keycloak Admin API"]
    DB[("foidb<br/>PostgreSQL")]
    RMA["request-management-api"]
    WEB["forms-flow-web<br/>(bell + comments)"]

    D -- "serviceid=dedupe" --> R
    P -- "pdfstitchforharms" --> R
    Z -- "pdfstitchforharms / pdfstitchforredline / pdfstitchforresponsepackage" --> R
    R -- XREAD --> NM
    NM -- "user names, group members" --> KC
    NM -- "INSERT notifications, users, comments" --> DB
    RMA -- "SELECT" --> DB
    WEB -- "GET /api/foinotifications<br/>(page load + every 15 min)" --> RMA
```

The service is a single loop: block on the Redis stream for up to 5 seconds, handle each
message, remember the last message id, repeat. It has no HTTP server. (The Dockerfile's
`EXPOSE 6402`, the compose port `15550:5000`, and the GitOps Service and Route on port 5000
are leftovers; nothing listens on them.)

It shares the `foidb` schema with `request-management-api` (RMA) and writes to RMA's tables
directly with `psycopg2`. It does not call RMA, and it does not emit the socket.io events RMA
uses for live notifications, so what it writes is only seen at the browser's next fetch.

## Producers

| Producer (`foi-docreviewer/computingservices/…`) | When it writes | `serviceid` |
|---|---|---|
| `DedupeServices/rstreamio/redisstreamwriter.py` | Last file of an upload batch finished dedupe (`isbatchcompleted`) | `dedupe` |
| `PDFStitchServices/rstreamio/writer/redisstreamwriter.py` | Harms PDF stitch job complete or failed | `pdfstitchforharms` |
| `ZippingServices/services/notificationservice.py` | Harms, redline or response package zip complete or failed | `pdfstitchforharms`, `pdfstitchforredline`, `pdfstitchforresponsepackage` |

`CompressionServices` and `OCRServices` (Go) each contain a writer that would send
`serviceid=compression`, but nothing calls it today. If it is wired up, those messages take
the batch path below and produce a second "batch of records has been uploaded" notification
for the same upload.

## Message contract

A stream entry is a flat hash of strings (Redis has no other value type).

| Field | Used for | Notes |
|---|---|---|
| `serviceid` | Routing | Compared case-sensitively against the lower-case values in `util/enums.py`; anything else is a batch upload |
| `ministryrequestid` | Request lookup | `FOIMinistryRequests.foiministryrequestid`; the latest version is used |
| `createdby` | Actor | IDIR such as `jdoe@idir`. Recorded as `createdby` on every row, added as a recipient, and (batch only) looked up in Keycloak for the display name |
| `errorflag` | Message text | `"YES"` or `"NO"`. Ignored on the batch path |
| `batch` | — | Sent by dedupe, not used |
| `createdat` | Comment timestamp | Batch path only; any format PostgreSQL accepts for a `timestamp` (dedupe sends `%m/%d/%Y, %H:%M:%S.%f`). Missing: `datetime.now()` |
| `totalskippedfilecount` | Harms text | Integer as string; `> 0` wins over `errorflag` |
| `totalskippedfiles` | Harms text | JSON array of file names, as a string |
| `feeoverridereason` | Extra comment | Response package only; empty string means none |

Example entries:

```text
serviceid=dedupe ministryrequestid=4521 createdby=jdoe@idir errorflag=NO batch=8f2c... createdat="11/02/2026, 14:03:11.123456"
serviceid=pdfstitchforharms ministryrequestid=4521 createdby=jdoe@idir errorflag=NO totalskippedfilecount=1 totalskippedfiles=["scan 7.pdf"]
serviceid=pdfstitchforresponsepackage ministryrequestid=4521 createdby=jdoe@idir errorflag=NO feeoverridereason=Waived per director
```

The classes in `io/message/schemas/notification.py` look like marshmallow schemas but are
plain objects: the processor copies the message into the instance with
`__dict__.update(message)` and no validation happens. A field missing from the message
therefore resolves to the class attribute, a marshmallow `Field` object, not `None`.
Producers must always send every field the path reads.

## Processing, step by step

`io/redis_stream/reader/notification.py`

1. Read the saved position from Redis key `<consumer_id>:lastid` (same Redis, DB 0).
2. `XREAD` from that id, blocking 5 s. With no saved id, walrus reads from `0-0`, the
   **start of the stream**: the `--start-from` option is logged but never used.
3. For each entry: stringify keys and values, strip every `b'` and **every single quote**,
   `json.loads`, and hand the dict to `notificationprocessor.handlemessage`. Any exception is
   logged and swallowed.
4. Save the entry id to `<consumer_id>:lastid`, then go to the next.

This is a plain reader, not a consumer group: no acknowledgement, no pending list, no retry,
no dead-letter stream. A message that raises is skipped for good; a crash between step 3 and
step 4 handles the message again after restart. Run exactly one instance per consumer id.

`io/message/processor/notificationprocessor.py` routes on `serviceid`:

| `serviceid` | Notification type | Text builder |
|---|---|---|
| `pdfstitchforharms` | `PDFStitch` | `__createmessage(errorflag, totalskippedfilecount, totalskippedfiles)` |
| `pdfstitchforredline` | `PDFStitch` | `__createredlinemessage(errorflag)` |
| `pdfstitchforresponsepackage` | `PDFStitch` | `__createresponsemessage(errorflag)` + optional fee override comment |
| anything else | `Records` | "A batch of records has been uploaded by " + Keycloak name of `createdby` |

Each handler calls, in order:

**`notificationservice.createnotification("ministryrequest", id, {"message": text}, type, createdby)`**

1. `FOIMinistryRequest.getrequest`: latest version of the ministry request joined to
   `FOIRequests`, `ProgramAreas` (`bcgovcode`) and `FOIRequestStatuses` (current state name).
2. `notificationuser.getnotificationusers`: for `Records`/`PDFStitch` this is the general
   branch: ministry assignee (`assignedministryperson`) + IAO assignee (`assignedto`) + active
   watchers from `FOIRequestWatchers` + the triggering user. Duplicates are dropped by user id.
   The triggering user is kept for these two types only.
3. If there are recipients: insert into `FOIRequestNotifications` (`notification` is JSON
   `{"message": "..."}`; `notificationtypeid`/`label` looked up in `NotificationTypes` by
   `name`).
4. Muting: evaluate `MUTE_NOTIFICATION` for the request's `bcgovcode`, request type and state,
   and fetch the members of `assignedministrygroup` from Keycloak.
5. Insert one `FOIRequestNotificationUsers` row per recipient; `isdeleted = mute` for members
   of the ministry group, `false` for everyone else. User type label comes from
   `common/notificationusertypes.json`, the id from `NotificationUserTypes`.

**`commentservice.createcomment(..., type=2, createdat)`** inserts a `FOIRequestComments`
row with `commenttypeid = 2` (system comment), the request's current `version`,
`commentsversion = 1`, no tags, no parent.

`DefaultMethodResult` values are returned up the chain but nothing reads them.

## Code map

```text
main.py                    setup_app() (logging) then the stream reader; used by the local stack
rio.py                     the stream reader without logging setup; used in OpenShift
entrypoint.sh              image entrypoint: python rio.py $ && python main.py
config.py                  environment variables
common/
  notificationtypes.json       notification types (reference only; types are read from the DB)
  notificationusertypes.json   recipient-type → label map, loaded at import
notification_api/
  io/redis_stream/
    redisstreamdb.py           walrus Database (Redis DB 0, keepalive, health check)
    reader/notification.py     the read loop (typer command: start CONSUMER_ID)
  io/message/
    processor/notificationprocessor.py   routing and message text
    schemas/notification.py              message field lists (not validated)
  services/
    notificationservice.py     create notification + recipient rows, muting
    commentservice.py          create system comment
    notifications/
      notificationuser.py      recipient rules (also holds RMA's rules for other types)
      notificationconfig.py    type lookups, MUTE_NOTIFICATION, FOI_NOTIFICATION_DAYS
    external/keycloakadminservice.py     Keycloak Admin REST calls
  dao/
    db.py                      new psycopg2 connection per call
    models/*.py                raw SQL per table
  exceptions/, status.py, default_method_result.py, version.py   carried over from RMA; mostly unused
```

`notificationuser.py` and `notificationconfig.py` are copies of RMA's
`request_api/services/notifications/` modules. Only the general branch is reachable here; the
comment, watcher, assignment and group branches serve notification types this service never
receives. When you change recipient rules in RMA, check whether this copy needs the same
change, and the reverse.

## Database

Reads: `FOIMinistryRequests`, `FOIRequests`, `ProgramAreas`, `FOIRequestStatuses`,
`FOIRequestWatchers`, `NotificationTypes`, `NotificationUserTypes`, `OperatingTeams`.
Writes: `FOIRequestNotifications`, `FOIRequestNotificationUsers`, `FOIRequestComments`.

The schema is owned by RMA's Alembic migrations (`request-management-api/migrations`); there
are no migrations here. `NotificationTypes` must contain active rows named `Records` and
`PDFStitch`, and `NotificationUserTypes` active rows labelled `assignee` and `watcher`. If you
rename or deactivate those, this service breaks.

Every query opens and closes its own connection (no pool): about 7 connections per message
plus 2 per recipient. Each insert is committed on its own, so a notification can be
saved without its recipients or comment if a later step fails.

## Keycloak

`KeycloakAdminService` gets a token with the password grant
(`KEYCLOAK_ADMIN_CLIENT_ID` + secret, `KEYCLOAK_ADMIN_SRVACCOUNT` + password) **for every
call**; nothing is cached. Calls per message:

- name lookup (batch path only): `users?q=idir_username:<idir>`, then the upper-case IDIR
  without `@idir`, then `users?username=<idir>`;
- group members (only when recipients exist): `GET /groups` to find the group by name, then
  `GET /groups/<id>/members`. `OperatingTeams.type` is read for the group but not used.

The service account needs realm-management rights to search users and list groups and their
members (for example `view-users` and `query-groups`). Locally it uses the DEV
Keycloak; do not create or change Keycloak clients for local work.

## Configuration

See the [README](../README.md#configuration) for the full list. Things to know:

- `MUTE_NOTIFICATION` is parsed with `json.loads` for every notification that has recipients;
  invalid JSON makes every such message fail. Keys are `bcgovcode` values in upper case.
- `NOTIFICATION_REDIS_HEALTHCHECK_INT` must be an integer.
- Values are `str()`-ed when creating the Redis client, so an unset host becomes the string
  `"None"` and fails at the first read, not at start-up.
- `common/*.json` and `config` are opened relative to the working directory: start the
  process from the service folder (`/app` in the image).

## Running locally

Preferred: the `foi-dev-environment` stack (`bash scripts/up.sh`). It builds
`dockerfile.local` and runs `python main.py notification-local`, with environment from
`generated/notification-manager.env` (`scripts/env-for.sh notification-manager`). After a
code change: `scripts/restart.sh notification-manager`. Logs:
`scripts/logs.sh --errors notification-manager`.

The stack's pipeline check (`tests/pipeline-check.sh`) uploads records and waits for the
notification. Set `CHECK_UPLOADER` to an IDIR that DEV Keycloak resolves to a user with a
first and last name; the Keycloak service account itself has none and the batch message
fails with `'NoneType' object is not subscriptable` or `can only concatenate str (not
"NoneType")`.

The `docker-compose.yml` in this folder predates the shared stack: it expects an external
`services-network` and a `.env` built from `sample.env`.

Automated tests: `scripts/run-tests.sh` (see the [README](../README.md#tests)). They start the
worker with the deployed command, `python rio.py $`, add messages to a real Redis stream and
check the rows written to PostgreSQL. `tests/schema.sql` holds only the tables and columns this
service uses; update it when a query here starts using a new one.

Useful Redis commands while testing:

```bash
XLEN  FOINOTIFICATION                      # messages in the stream
XREVRANGE FOINOTIFICATION + - COUNT 5      # latest messages
GET   notification-local:lastid            # where the local consumer is
```

Use `scripts/redis-reset.sh` to clear local streams. Never `FLUSHALL`/`FLUSHDB`.

## Build and deployment

| Step | Where |
|---|---|
| Image build | `.github/workflows/ci-build-images.yaml`, catalog entry in `.github/configuration/service-catalog.yaml`. Runs on PRs to `dev`/`main` that touch `notification-manager/`; tags the image with the PR number and pushes it to the OpenShift registry. Manual runs take a tag. |
| Image | `Dockerfile`, and `dockerfile.local` for local use; both `python:3.13.17-trixie`, the base image RMA uses. Packages install from the hash-locked `requirements.txt` |
| Tests | `.github/workflows/notification-manager-python-checks.yml` runs `scripts/run-tests.sh` on PRs to `dev`/`main` that touch `notification-manager/` |
| Deployment | `tenant-gitops-d7abee/foi-flow` (`values.yaml`, `values-<env>.yaml`), synced by Argo CD into `d7abee-dev/test/prod` |
| Secrets | dev/test: Vault agent injects `d7abee-nonprod/notificationmanager<env>` as a file that the start command sources. prod: `secretKeyRef` env from Kubernetes Secrets `notification-manager` and `patroni-foi` (DB user/password) |
| Start command | dev/test (GitOps `command`): `. /vault/secrets/notificationmanager<env> && python rio.py $ && python main.py`. prod: the image entrypoint, `python rio.py $ && python main.py` |
| Scaling | `replicaCount: 1`. Do not scale up: replicas sharing a consumer id each handle every message |
| Restart | CronJob `restart-pods`, 03:00 America/Vancouver, scales the Deployment to 0 and back to 1 every night |

Do not edit the GitOps repo for local needs; it is the source of truth for deployed config.

Two consequences of the deployed start command:

- `rio.py $` starts the reader with consumer id `$`, so the position key is **`$:lastid`**.
  Changing the command or consumer id makes it start from the beginning of the stream and
  re-send every notification the stream still holds.
- `rio.py` never returns, so `python main.py` never runs and **`configure_logging()` is never
  called in OpenShift**. Python's default root level (WARNING) applies: `logging.info` lines
  are dropped, while `print()` output, `logging.error` and `logging.exception` appear.

## Operations

**Is it healthy?** There is no health endpoint or metric. Check that the pod is running, that
the log shows `stream connected...` and `processing <id>::...` lines when users upload, and
that `<consumer_id>:lastid` keeps up with the newest stream id (`XREVRANGE ... COUNT 1`).

**A user did not get a notification.** Find the message by ministry request id in the stream
(`XRANGE` around the time), then grep the pod log for the stream id or request id. Errors are
printed as `Error in processing message:` plus the exception, or as `getrequest error:` from the
request lookup. Then check: recipients (assignees and watchers on that ministry request at the
time), muting rules, and `isdeleted` on the `FOIRequestNotificationUsers` rows.

**Re-sending a lost notification.** Fix the cause, then `XADD` a copy of the original fields
to the stream; the service handles it as a new message. Do not move `$:lastid` backwards:
that replays every later message too.

**Stream growth.** The producers `XADD` without `MAXLEN` and this service does not delete what
it has read, so the stream only grows. Trimming is safe for entries older than the current `lastid`.

Read-only access to DEV/TEST/PROD is through `ssh bc-gov` and `oc` (`get`, `describe`, `logs`).
Never print secret values.

## Known issues and technical debt

Ordered roughly by risk.

1. **Messages are lost on any error.** No retry or dead-letter, and the DAO layer catches and
   logs its own exceptions, so partial writes (notification without users or comment) are
   possible. Moving to a Redis consumer group with `XACK` after a successful, single-transaction
   write would fix both.
2. **SQL built with `str.format`.** `ministryrequestid`, notification type names and group names
   are interpolated into SQL. Values come from internal producers and the database, but a
   malformed `ministryrequestid` still becomes a SQL error, and the pattern should be replaced
   with parameters.
3. **Message decoding strips all single quotes** (step 3 above), corrupting file names and fee
   override reasons. A skipped file name with an apostrophe makes the whole harms message fail,
   so its notification and comment are lost. Non-ASCII characters are garbled too.
   Decode bytes with `.decode()` instead of string replacement.
4. **Logging is not configured in OpenShift**, and much of the output is `print()`. Fix the start
   command (or call `setup_app()` from `rio.py`) and adopt structured logging like the
   docreviewer workers.
5. **`errorflag` is ignored for upload batches**, so failed batches report success.
6. **A Keycloak token per call** and a new DB connection per query; fine at current volume, but
   each message costs several token requests.
7. **`--start-from` does nothing**, and the reader starts at the beginning of the stream when no
   `lastid` exists.
8. **Copied RMA code** (`notificationuser.py`, `notificationconfig.py`, models) drifts from RMA.
9. **Dead configuration**: `DIVISION_PDF_STITCH_SERVICE_KEY`, exposed ports, the GitOps
    Service/Route, `common/notificationtypes.json`, unused exception and status modules.
10. **Test gaps.** `tests/` covers message text, recipients, basic muting, failed messages and
    restart. Not covered: the muting exceptions (`state_exceptions`, `type_exceptions`), the
    Keycloak lookup fallbacks, and the known bugs above.

## Changing the service: checklist

- New event type: add a `serviceid` in `util/enums.py`, a handler in `notificationprocessor`, and
  the producer change in `foi-docreviewer`. If it needs a new notification type, add the
  `NotificationTypes` row through an RMA Alembic migration and make sure forms-flow-web shows it.
- Changing a message field: change every producer and this consumer together; old messages
  may still be in the stream when the new version starts.
- Changing recipient rules: keep RMA's copy in mind (see "Code map").
- Add or update a test in `tests/test_worker.py` and run `scripts/run-tests.sh`.
- Run it end to end on the local stack before opening the PR, and list what you checked.
