"""Build S3 base URLs from the configured scheme and host."""

import os


def s3_base_url(host):
    """Return ``<scheme>://<host>`` for an S3 host given as ``host[:port]``.

    ``OSS_S3_SCHEME`` defaults to ``https``, so deployed environments are
    unchanged; local object storage that serves plain HTTP sets it to ``http``.
    The host keeps no scheme because ``AWSRequestsAuth`` signs the ``Host``
    header with that exact value.
    """
    scheme = os.getenv('OSS_S3_SCHEME') or 'https'
    return f'{scheme}://{host}'
