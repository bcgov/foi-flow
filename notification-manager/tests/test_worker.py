"""Stream message in, notification, recipients and comment out."""
from datetime import datetime

import pytest

BATCH = dict(serviceid='dedupe', errorflag='NO', ministryrequestid=1, createdby='jdoe@idir', batch='b1')
STITCH = dict(errorflag='NO', ministryrequestid=1, createdby='jdoe@idir')
HARMS = dict(STITCH, serviceid='pdfstitchforharms', totalskippedfilecount=0, totalskippedfiles='[]')
REDLINE = dict(STITCH, serviceid='pdfstitchforredline', feeoverridereason='')
RESPONSE = dict(STITCH, serviceid='pdfstitchforresponsepackage', feeoverridereason='')

NOTIFICATIONS = ('select notification, notificationtypelabel, requestid, version, idnumber, axisnumber, foirequestid, '
                 'createdby from "FOIRequestNotifications" order by notificationid')
COMMENTS = 'select comment from "FOIRequestComments" order by commentid'
RECIPIENTS = ('select userid, notificationusertypelabel, isdeleted from "FOIRequestNotificationUsers" '
              'order by notificationuserid')


@pytest.mark.parametrize('message, label, text', [
    (BATCH, 'records', 'A batch of records has been uploaded by Doe, Jane'),
    (HARMS, 'pdfstitch', 'Records for harms are ready for export'),
    (dict(HARMS, errorflag='YES'), 'pdfstitch', 'Preparing records for harms export failed. Please Try Again'),
    (dict(HARMS, totalskippedfilecount=2, totalskippedfiles='["a.pdf", "b.pdf"]'), 'pdfstitch',
     'a.pdf, b.pdf file(s) could not be added to package, please check record for errors'),
    (REDLINE, 'pdfstitch', 'Redlines for sign off ready for download'),
    (dict(REDLINE, errorflag='YES'), 'pdfstitch', 'Creating the redlines for sign off failed. Please try again'),
    (RESPONSE, 'pdfstitch', 'Release Package ready for download'),
    (dict(RESPONSE, errorflag='YES'), 'pdfstitch', 'Creating the Release Package failed. Please try again'),
])
def test_message_creates_notification_recipients_and_comment(worker, message, label, text):
    worker.process_message(**message)

    assert worker.rows(NOTIFICATIONS) == [
        ({'message': text}, label, 1, 2, 'EDU-1', 'EDU-2026-1', 1, 'jdoe@idir')]
    assert worker.rows(COMMENTS) == [(text,)]
    assert worker.rows(RECIPIENTS) == [
        ('edu@idir', 'assignee', False), ('iao@idir', 'assignee', False),
        ('watcher@idir', 'watcher', False), ('jdoe@idir', 'assignee', False)]


@pytest.mark.parametrize('createdat', ['12/17/2026, 10:11:12.123000', '2026-12-17 10:11:12.123'])
def test_batch_comment_keeps_the_producer_timestamp(worker, createdat):
    # The Python workers and the Go compression/OCR workers send different formats.
    worker.process_message(**BATCH, createdat=createdat)

    assert worker.rows('select created_at from "FOIRequestComments"') == [(datetime(2026, 12, 17, 10, 11, 12, 123000),)]


def test_fee_override_reason_is_saved_as_its_own_comment(worker):
    worker.process_message(**dict(RESPONSE, feeoverridereason='Waived by director'))

    assert worker.rows(COMMENTS) == [('Waived by director',), ('Release Package ready for download',)]


def test_muted_request_hides_notification_from_ministry_users_only(worker):
    worker.process_message(**dict(REDLINE, ministryrequestid=2))

    assert worker.rows(RECIPIENTS) == [
        ('mcf@idir', 'assignee', True), ('iao@idir', 'assignee', False), ('jdoe@idir', 'assignee', False)]


@pytest.mark.parametrize('bad', [{'createdby': 'unknown@idir'}, {'ministryrequestid': 999}])
def test_failed_message_does_not_stop_the_worker(worker, bad):
    worker.process_message(**dict(BATCH, **bad))
    assert worker.rows(NOTIFICATIONS) == []

    worker.process_message(**REDLINE)
    assert len(worker.rows(NOTIFICATIONS)) == 1


def test_restart_resumes_after_the_last_processed_message(worker):
    worker.process_message(**BATCH)
    worker.stop()
    missed = worker.send(**REDLINE)
    worker.start()
    worker.wait_for(missed)

    assert [row[1] for row in worker.rows(NOTIFICATIONS)] == ['records', 'pdfstitch']
