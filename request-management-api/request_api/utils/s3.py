"""Read S3 host settings that may carry a scheme."""

from urllib.parse import urlsplit


def split_s3_host(value):
    """Split an S3 host setting into ``(base_url, host)``.

    Deployed environments set ``host[:port]``, which keeps the historical
    ``https://`` base URL. A local environment can set a full URL such as
    ``http://s3.foi.localhost:8334`` to use plain HTTP. ``host`` is always the
    bare ``host[:port]``, because ``AWSRequestsAuth`` signs the ``Host`` header
    with that exact value.
    """
    if value and '://' in value:
        return value.rstrip('/'), urlsplit(value).netloc
    return f'https://{value}', value
