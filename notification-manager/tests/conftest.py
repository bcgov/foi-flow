"""Run the deployed worker command against real Redis and PostgreSQL, with a stub Keycloak."""
import json
import os
import signal
import subprocess
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, urlparse

import psycopg2
import pytest
from walrus import Database

SERVICE_DIR = Path(__file__).resolve().parents[1]
STREAM = 'FOINOTIFICATION'
POSITION_KEY = '$:lastid'
MUTE = {'MCF': {'request_types': ['Personal'], 'state_exceptions': [], 'type_exceptions': []}}
GROUPS = {'edu-group': ('EDU Ministry Team', 'EDU'), 'mcf-group': ('MCF Ministry Team', 'MCF')}


def keycloak_user(name, first='First', last='Last'):
    return {'id': name, 'username': name, 'firstName': first, 'lastName': last,
            'attributes': {'idir_username': [name]}}


class KeycloakStub(BaseHTTPRequestHandler):
    def reply(self, body, status=200):
        self.send_response(status)
        self.end_headers()
        self.wfile.write(json.dumps(body).encode())

    def do_POST(self):
        self.rfile.read(int(self.headers['Content-Length']))
        self.reply({'access_token': 'stub-token', 'expires_in': 300})

    def do_GET(self):
        if self.headers.get('Authorization') != 'Bearer stub-token':
            return self.reply({}, 401)
        url = urlparse(self.path)
        if url.path.endswith('/members'):
            return self.reply([keycloak_user(GROUPS[url.path.split('/')[-2]][1])])
        if url.path.endswith('/groups'):
            return self.reply([{'id': key, 'name': name} for key, (name, _) in GROUPS.items()])
        known = parse_qs(url.query).get('q') == ['idir_username:jdoe@idir']
        return self.reply([keycloak_user('JDOE', 'Jane', 'Doe')] if known else [])

    def log_message(self, *args):
        pass


class Worker:
    def __init__(self, env, redis, connection):
        self.env, self.redis, self.connection, self.process = env, redis, connection, None

    def start(self):
        # Same command as entrypoint.sh: "$" is the consumer id that names the saved position.
        self.process = subprocess.Popen(['python', 'rio.py', '$'], cwd=SERVICE_DIR, env=self.env)

    def stop(self):
        if self.process and self.process.poll() is None:
            self.process.send_signal(signal.SIGTERM)
            self.process.wait(10)

    def send(self, **message):
        return self.redis.Stream(STREAM).add(message, id='*')

    def wait_for(self, message_id, timeout=30):
        deadline = time.monotonic() + timeout
        while self.redis.get(POSITION_KEY) != message_id:
            assert self.process.poll() is None, 'worker exited'
            assert time.monotonic() < deadline, f'message {message_id} was not processed'
            time.sleep(0.1)

    def process_message(self, **message):
        self.wait_for(self.send(**message))

    def rows(self, sql):
        with self.connection.cursor() as cursor:
            cursor.execute(sql)
            return cursor.fetchall()


@pytest.fixture
def worker():
    connection = psycopg2.connect(
        host=os.environ['DATABASE_HOST'], port=os.environ['DATABASE_PORT'], dbname=os.environ['DATABASE_NAME'],
        user=os.environ['DATABASE_USERNAME'], password=os.environ['DATABASE_PASSWORD'])
    connection.autocommit = True
    with connection.cursor() as cursor:
        cursor.execute('DROP SCHEMA public CASCADE; CREATE SCHEMA public;')
        cursor.execute((SERVICE_DIR / 'tests/schema.sql').read_text())
    redis = Database(host=os.environ['NOTIFICATION_REDIS_HOST'], port=os.environ['NOTIFICATION_REDIS_PORT'],
                     password=os.environ['NOTIFICATION_REDIS_PASSWORD'])
    redis.delete(STREAM, POSITION_KEY)
    keycloak = ThreadingHTTPServer(('127.0.0.1', 0), KeycloakStub)
    threading.Thread(target=keycloak.serve_forever, daemon=True).start()
    env = dict(
        os.environ, NOTIFICATION_STREAM_KEY=STREAM, MUTE_NOTIFICATION=json.dumps(MUTE),
        KEYCLOAK_ADMIN_HOST=f'http://127.0.0.1:{keycloak.server_port}', KEYCLOAK_ADMIN_REALM='test',
        KEYCLOAK_ADMIN_CLIENT_ID='test', KEYCLOAK_ADMIN_CLIENT_SECRET='test',
        KEYCLOAK_ADMIN_SRVACCOUNT='test', KEYCLOAK_ADMIN_SRVPASSWORD='test')
    running = Worker(env, redis, connection)
    running.start()
    yield running
    running.stop()
    keycloak.shutdown()
    connection.close()
