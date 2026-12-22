# Notification Manager

A background worker that turns document-pipeline events into the bell notifications and
system comments FOI staff see on a ministry request in FOI Flow.

When the document reviewer pipeline finishes a step that a person is waiting on (a batch
of records finished deduplication, a harms package, redline package or release package is
ready or failed), the pipeline worker writes one message to a Redis stream. Notification
Manager reads that stream, works out who should be told, and writes the notification and a
system comment straight into the FOI Flow database (`foidb`). It has no HTTP API and no UI.

| | |
|---|---|
| Language / runtime | Python 3.13 (container `python:3.13.17-trixie`) |
| Input | Redis stream `NOTIFICATION_STREAM_KEY` (normally `FOINOTIFICATION`) |
| Output | `foidb` tables `FOIRequestNotifications`, `FOIRequestNotificationUsers`, `FOIRequestComments` |
| External calls | Keycloak Admin REST API (user names, ministry group members) |
| Deployed as | OpenShift Deployment `notification-manager`, namespace `d7abee-<env>`, 1 replica |

## Documentation

- [Product overview](docs/product-overview.md): what users see, which events produce
  which messages, who receives them and how ministry muting works.
- [Developer guide](docs/developer-guide.md): architecture, message contract, code map,
  configuration, local development, deployment, operations and known issues.

## Quick start (local)

The supported way to run it is the shared local stack in the `foi-dev-environment`
repository (see its README), which runs Redis, PostgreSQL, the document pipeline and this
worker together and generates its environment for you:

```bash
cd <your foi-dev-environment checkout>
bash scripts/up.sh                          # whole stack, including notification-manager
scripts/restart.sh notification-manager     # after changing code here
scripts/env-for.sh notification-manager     # print the generated environment
```

Do not hand-copy credentials; `env-for.sh` and `scripts/fetch-dev-secrets.sh` provide the
Keycloak admin service account from DEV.

To run the worker on its own against services you already have:

```bash
cd notification-manager
python3.13 -m venv venv && . venv/bin/activate
pip install -r requirements.txt
set -a; . ./.env; set +a                    # variables listed below; see sample.env
python main.py notification-local           # consumer id "notification-local"
```

Run it from this directory: the code opens `common/*.json` and imports `config` by
relative path.

To see it work, add a message to the stream (use a real ministry request id and an IDIR
that DEV Keycloak knows, or name formatting fails):

```bash
redis-cli -a "$NOTIFICATION_REDIS_PASSWORD" XADD "$NOTIFICATION_STREAM_KEY" '*' \
  serviceid pdfstitchforredline ministryrequestid 1 createdby jdoe@idir errorflag NO
```

The request's assignees and watchers then get "Redlines for sign off ready for download"
in the bell, and the same text appears as a system comment on the request.

## Configuration

| Variable | Required | Purpose |
|---|---|---|
| `NOTIFICATION_REDIS_HOST`, `NOTIFICATION_REDIS_PORT`, `NOTIFICATION_REDIS_PASSWORD` | yes | Redis holding the stream (DB 0) |
| `NOTIFICATION_REDIS_HEALTHCHECK_INT` | no (10) | Redis connection health-check interval, seconds |
| `NOTIFICATION_STREAM_KEY` | yes | Stream to read; must match what the pipeline workers write |
| `DATABASE_HOST`, `DATABASE_PORT`, `DATABASE_NAME`, `DATABASE_USERNAME`, `DATABASE_PASSWORD` | yes | `foidb` (FOI Flow database) |
| `KEYCLOAK_ADMIN_HOST`, `KEYCLOAK_ADMIN_REALM` | yes | Keycloak base URL (without `/auth`) and realm |
| `KEYCLOAK_ADMIN_CLIENT_ID`, `KEYCLOAK_ADMIN_CLIENT_SECRET` | yes | Client used for the password grant |
| `KEYCLOAK_ADMIN_SRVACCOUNT`, `KEYCLOAK_ADMIN_SRVPASSWORD` | yes | Service account allowed to read users and groups |
| `MUTE_NOTIFICATION` | no | JSON rules that hide notifications from ministry users; see the [product overview](docs/product-overview.md#muting-notifications-for-ministry-users) |
| `LOG_ROOT`, `LOG_BASIC`, `LOG_<MODULE>` | no | Log levels (only applied when started through `main.py`) |

`DIVISION_PDF_STITCH_SERVICE_KEY` is read by `config.py` but not used.

In OpenShift the values come from Vault in dev/test (`d7abee-nonprod/notificationmanager<env>`)
and from Kubernetes Secrets in prod; the deployment is defined in `tenant-gitops-d7abee/foi-flow`,
not in this repository.

## Tests

```bash
cd notification-manager
scripts/run-tests.sh                # needs Docker only; extra arguments go to pytest
```

The script builds the service image and runs `tests/` inside it against throwaway PostgreSQL
and Redis containers with a stub Keycloak. `.github/workflows/notification-manager-python-checks.yml`
runs the same script on every PR that touches this folder.

The tests do not cover real Keycloak logins or the document pipeline. Check those on the
local stack: upload records to a request, or add a message as shown above, then check the
bell, the request's comments and, from `foi-dev-environment`,
`scripts/logs.sh --errors notification-manager`.

## Dependencies

Direct dependencies are listed in `requirements.in`. `requirements.txt` is generated from it
and locks every package with hashes, so do not edit it by hand: change `requirements.in`, run
the command in its header, then run the tests.

## Contributing

Use ticket-prefixed commits (`FOIMOD-1234-Short description`) and open PRs against `dev`.
A PR touching this folder builds the `notification-manager` image tagged with the PR
number (`.github/workflows/ci-build-images.yaml`). If you change the stream message
contract, change the producers in `foi-docreviewer/computingservices` in step and say so in
the PR.
