#!/usr/bin/env bash
# Build the service image and run tests/ inside it against throwaway PostgreSQL and Redis containers.
# The image runs as a non-root user, so test packages go to a --user install under /tmp.
# Set TEST_BASE_IMAGE to test an existing image instead of building one. Extra arguments go to pytest.
set -euo pipefail
service_dir=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd)
project="notification-manager-tests-$$"
image=${TEST_BASE_IMAGE:-$project}

cleanup() {
    docker rm -f "$project-postgres" "$project-redis" >/dev/null 2>&1 || true
    docker network rm "$project" >/dev/null 2>&1 || true
    if [[ "$image" = "$project" ]]; then docker rmi "$project" >/dev/null 2>&1 || true; fi
}
trap cleanup EXIT

if [[ "$image" = "$project" ]]; then
    docker build -f "$service_dir/${TEST_DOCKERFILE:-Dockerfile}" -t "$image" "$service_dir"
    docker run --rm --entrypoint python "$image" -m pip check
fi

docker network create "$project" >/dev/null
docker run -d --name "$project-postgres" --network "$project" -e POSTGRES_PASSWORD=test-only postgres:12.22 >/dev/null
docker run -d --name "$project-redis" --network "$project" redis:8.6.2 redis-server --requirepass test-only >/dev/null
for _ in $(seq 60); do
    if docker exec "$project-postgres" pg_isready -q -h 127.0.0.1 -U postgres; then break; fi
    sleep 1
done

docker run --rm --network "$project" \
    -v "$service_dir:/service:ro" -w /service \
    -e DATABASE_HOST="$project-postgres" -e DATABASE_PORT=5432 -e DATABASE_NAME=postgres \
    -e DATABASE_USERNAME=postgres -e DATABASE_PASSWORD=test-only \
    -e NOTIFICATION_REDIS_HOST="$project-redis" -e NOTIFICATION_REDIS_PORT=6379 \
    -e NOTIFICATION_REDIS_PASSWORD=test-only -e HOME=/tmp \
    --entrypoint sh "$image" -c \
    'python -V && python -m pip install -q --user --disable-pip-version-check --no-cache-dir ${0} && python -m pytest -p no:cacheprovider "$@"' \
    "${TEST_REQUIREMENTS:--r requirements-test.txt}" tests "$@"
