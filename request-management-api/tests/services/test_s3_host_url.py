"""OSS_S3_HOST may carry a scheme: S3 URLs use it, defaulting to https, and signing keeps the bare host."""

import pytest

from request_api.services import documentservice as documentservice_module
from request_api.services import recordservice as recordservice_module
from request_api.services.external import storageservice as storageservice_module
from request_api.utils.s3 import split_s3_host

# (OSS_S3_HOST value, expected base URL, expected signing host)
HOSTS = [
    ('storage:8333', 'https://storage:8333', 'storage:8333'),
    ('https://storage:8333', 'https://storage:8333', 'storage:8333'),
    ('http://storage:8334', 'http://storage:8334', 'storage:8334'),
    ('http://storage:8334/', 'http://storage:8334', 'storage:8334'),
]


@pytest.mark.parametrize('value, baseurl, host', HOSTS)
def test_split_s3_host(value, baseurl, host):
    assert split_s3_host(value) == (baseurl, host)


def test_split_s3_host_keeps_unset_value():
    assert split_s3_host(None) == ('https://None', None)


@pytest.fixture(params=HOSTS, ids=[value for value, _, _ in HOSTS])
def s3config(request, monkeypatch):
    """Configure the services as if OSS_S3_HOST had the given value at import; return (base URL, host)."""
    value, baseurl, host = request.param
    monkeypatch.setattr(storageservice_module, 's3baseurl', baseurl)
    monkeypatch.setattr(storageservice_module, 's3host', host)
    monkeypatch.setattr(storageservice_module, 'formsbucket', 'forms')
    monkeypatch.setattr(storageservice_module, 'accesskey', 'key')
    monkeypatch.setattr(storageservice_module, 'secretkey', 'secret')
    monkeypatch.setattr(storageservice_module.storageservice, 's3baseurl', baseurl)
    monkeypatch.setattr(storageservice_module.storageservice, 's3host', host)
    monkeypatch.setattr(recordservice_module.recordservice, 's3baseurl', baseurl)
    monkeypatch.setenv('OSS_S3_HOST', value)
    return baseurl, host


def test_uploadbytes_uses_base_url_and_signs_bare_host(s3config, monkeypatch):
    baseurl, host = s3config
    calls = []

    class Response:
        class request:
            headers = {'x-amz-date': 'date', 'Authorization': 'auth'}

    def put(url, **kwargs):
        calls.append((url, kwargs))
        return Response()

    monkeypatch.setattr(storageservice_module.requests, 'put', put)

    result = storageservice_module.storageservice().uploadbytes('file.pdf', b'pdf', 'EDU', 'EDU-2026-1')

    expected = f'{baseurl}/forms/EDU/EDU-2026-1/file.pdf'
    assert result['documentpath'] == expected
    assert [url for url, _ in calls] == [expected, expected]
    assert calls[0][1]['auth'].aws_host == host


def test_downloadtemplate_uses_base_url(s3config, monkeypatch):
    baseurl, _ = s3config
    requested = []

    class Template:
        text = '<html/>'

    def download(self, s3uri):
        requested.append(s3uri)
        return Template()

    monkeypatch.setattr(storageservice_module.storageservice, 'download', download)

    storageservice_module.storageservice().downloadtemplate('/TEMPLATES/EMAILS/template.html')

    assert requested == [f'{baseurl}/forms/TEMPLATES/EMAILS/template.html']


def test_s3client_endpoint_uses_base_url(s3config, monkeypatch):
    baseurl, _ = s3config
    clients = []
    monkeypatch.setattr(storageservice_module.boto3, 'client', lambda *args, **kwargs: clients.append(kwargs))
    docpathmapper = {'attributes': {'s3accesskey': 'key', 's3secretkey': 'secret'}}

    storageservice_module.storageservice()._storageservice__get_s3client('attachments', docpathmapper)

    assert clients[0]['endpoint_url'] == f'{baseurl}/'


def test_historical_documents_use_base_url(s3config, monkeypatch):
    baseurl, _ = s3config
    documents = [{
        'iscorresponcedocument': False, 'attributes': {}, 's3uripath': 'bucket/EDU-2026-1',
        'recordfilename': 'file.pdf', 'displayfilename': 'file.pdf', 'historicalrecordid': 1,
    }]
    monkeypatch.setattr(recordservice_module.HistoricalRecords, 'getdocuments', lambda axisrequestid: documents)

    result = recordservice_module.recordservice().gethistoricaldocuments('EDU-2026-1')

    assert result['records'][0]['s3uripath'] == f'{baseurl}/bucket/EDU-2026-1/file.pdf'


def test_copied_document_path_uses_base_url(s3config, monkeypatch):
    baseurl, _ = s3config
    copies = []

    def copy_file(self, source, bucket, filename):
        copies.append((source, bucket, filename))
        return {'ResponseMetadata': {'HTTPStatusCode': 200}}

    monkeypatch.setattr(documentservice_module.storageservice, 'copy_file', copy_file)
    documentpath = f'{baseurl}/forms/EDU/EDU-2026-1/attachments/file.pdf'

    result = documentservice_module.documentservice().copyrequestdocumenttonewlocation('records', documentpath)

    assert result == {'status': 'success', 'documentpath': f'{baseurl}/forms/EDU/EDU-2026-1/records/file.pdf'}
    assert copies == [('forms/EDU/EDU-2026-1/attachments/file.pdf', 'forms', 'EDU/EDU-2026-1/records/file.pdf')]
