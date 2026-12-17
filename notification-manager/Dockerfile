# For more information, please refer to https://aka.ms/vscode-docker-python
# FROM python:3.8
# test
# Necessary to pull images from bcgov and not hit Dockerhub quotas.
FROM python:3.13.17-trixie
EXPOSE 6402
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates curl netbase wget && rm -rf /var/lib/apt/lists/*

# Keeps Python from generating .pyc files in the container
ENV PYTHONDONTWRITEBYTECODE=1

# Turns off buffering for easier container logging
ENV PYTHONUNBUFFERED=1

WORKDIR /app
COPY requirements.txt /app/requirements.txt
# Wheels only, so no package runs setup code at install time. walrus is published only as a
# source package, so it is the one exception. --require-hashes pins every file.
RUN python -m pip install --no-cache-dir --require-hashes --only-binary :all: --no-binary walrus -r requirements.txt
COPY common/ /app/common/
COPY notification_api/ /app/notification_api/
COPY config.py main.py rio.py entrypoint.sh /app/

# Run as a non-root user. The worker writes no files. OpenShift replaces it with its own UID.
USER 1001
ENTRYPOINT ["/bin/sh", "/app/entrypoint.sh"]
