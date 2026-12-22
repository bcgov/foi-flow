"""Register announcement routes with FOI's production bearer-token validation."""
from request_api.auth import auth
from request_api.utils.util import allowedorigins
from .announcement_routes import create_announcement_namespace

API = create_announcement_namespace(auth.require, allowedorigins())
