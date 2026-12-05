"""S3 URLs use OSS_S3_SCHEME, defaulting to https, and keep the signed host unchanged."""

import pytest

from request_api.services import documentservice as documentservice_module
from request_api.services import recordservice as recordservice_module
from request_api.services.external import storageservice as storageservice_module
from request_api.utils.s3 import s3_base_url

HOST = 'storage:8333'


@pytest.fixture(params=[None, '', 'https', 'http'])
def scheme(request, monkeypatch):
    """Run each test unset, empty and with both schemes; yield the expected scheme."""
    if request.param is None:
        monkeypatch.delenv('OSS_S3_SCHEME', raising=False)
    else:
        monkeypatch.setenv('OSS_S3_SCHEME', request.param)
    return request.param or 'https'


@pytest.fixture
def s3config(monkeypatch):
    monkeypatch.setattr(storageservice_module, 's3host', HOST)
    monkeypatch.setattr(storageservice_module, 'formsbucket', 'forms')
    monkeypatch.setattr(storageservice_module, 'accesskey', 'key')
    monkeypatch.setattr(storageservice_module, 'secretkey', 'secret')
    monkeypatch.setattr(storageservice_module.storageservice, 's3host', HOST)
    monkeypatch.setattr(recordservice_module.recordservice, 's3host', HOST)
    monkeypatch.setenv('OSS_S3_HOST', HOST)


def test_s3_base_url(scheme):
    assert s3_base_url(HOST) == f'{scheme}://{HOST}'


def test_uploadbytes_uses_scheme_and_signs_bare_host(scheme, s3config, monkeypatch):
    calls = []

    class Response:
        class request:
            headers = {'x-amz-date': 'date', 'Authorization': 'auth'}

    def put(url, **kwargs):
        calls.append((url, kwargs))
        return Response()

    monkeypatch.setattr(storageservice_module.requests, 'put', put)

    result = storageservice_module.storageservice().uploadbytes('file.pdf', b'pdf', 'EDU', 'EDU-2026-1')

    expected = f'{scheme}://{HOST}/forms/EDU/EDU-2026-1/file.pdf'
    assert result['documentpath'] == expected
    assert [url for url, _ in calls] == [expected, expected]
    assert calls[0][1]['auth'].aws_host == HOST


def test_downloadtemplate_uses_scheme(scheme, s3config, monkeypatch):
    requested = []

    class Template:
        text = '<html/>'

    def download(self, s3uri):
        requested.append(s3uri)
        return Template()

    monkeypatch.setattr(storageservice_module.storageservice, 'download', download)

    storageservice_module.storageservice().downloadtemplate('/TEMPLATES/EMAILS/template.html')

    assert requested == [f'{scheme}://{HOST}/forms/TEMPLATES/EMAILS/template.html']


def test_s3client_endpoint_uses_scheme(scheme, s3config, monkeypatch):
    clients = []
    monkeypatch.setattr(storageservice_module.boto3, 'client', lambda *args, **kwargs: clients.append(kwargs))
    docpathmapper = {'attributes': {'s3accesskey': 'key', 's3secretkey': 'secret'}}

    storageservice_module.storageservice()._storageservice__get_s3client('attachments', docpathmapper)

    assert clients[0]['endpoint_url'] == f'{scheme}://{HOST}/'


def test_historical_documents_use_scheme(scheme, s3config, monkeypatch):
    documents = [{
        'iscorresponcedocument': False, 'attributes': {}, 's3uripath': 'bucket/EDU-2026-1',
        'recordfilename': 'file.pdf', 'displayfilename': 'file.pdf', 'historicalrecordid': 1,
    }]
    monkeypatch.setattr(recordservice_module.HistoricalRecords, 'getdocuments', lambda axisrequestid: documents)

    result = recordservice_module.recordservice().gethistoricaldocuments('EDU-2026-1')

    assert result['records'][0]['s3uripath'] == f'{scheme}://{HOST}/bucket/EDU-2026-1/file.pdf'


def test_copied_document_path_uses_scheme(scheme, s3config, monkeypatch):
    copies = []

    def copy_file(self, source, bucket, filename):
        copies.append((source, bucket, filename))
        return {'ResponseMetadata': {'HTTPStatusCode': 200}}

    monkeypatch.setattr(documentservice_module.storageservice, 'copy_file', copy_file)
    documentpath = f'{scheme}://{HOST}/forms/EDU/EDU-2026-1/attachments/file.pdf'

    result = documentservice_module.documentservice().copyrequestdocumenttonewlocation('records', documentpath)

    assert result == {'status': 'success', 'documentpath': f'{scheme}://{HOST}/forms/EDU/EDU-2026-1/records/file.pdf'}
    assert copies == [('forms/EDU/EDU-2026-1/attachments/file.pdf', 'forms', 'EDU/EDU-2026-1/records/file.pdf')]
