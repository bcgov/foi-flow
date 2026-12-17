# Notification Manager: product overview

For product owners, business analysts, testers and support staff. For how it is built and
run, see the [developer guide](developer-guide.md).

## What it does for users

Several things FOI staff ask for on a ministry request take minutes, not seconds: records
they upload are deduplicated and converted, and the packages they export (records for harms
review, redlines for sign-off, the release package) are assembled by background workers in
the document reviewer. Nobody should have to sit on the page waiting.

Notification Manager tells people when that work is done. For each finished job it:

1. adds a **bell notification** in the FOI Flow header for the people working on the request,
   and
2. adds a **system comment** to the request's comment history, so the event is recorded on
   the request itself.

Everything else in the notification bell (assignments, state changes, due-date reminders,
comments, @-mentions, watcher changes, payments, OIPC, and so on) is created by the request
management API, not by this service. Both end up in the same bell.

## Events and messages

| What happened | Started by | Bell and comment text |
|---|---|---|
| A batch of uploaded records finished deduplication and conversion | Uploading records on the Records tab | "A batch of records has been uploaded by *Last, First*" |
| Records for harms review are ready | "Prepare records for harms" export | "Records for harms are ready for export" |
| Some records could not go into the harms package | same | "*file1.pdf, file2.pdf* file(s) could not be added to package, please check record for errors" |
| Preparing records for harms failed | same | "Preparing records for harms export failed. Please Try Again" |
| Redlines for sign-off are ready | Redline package for sign-off | "Redlines for sign off ready for download" |
| Redline package failed | same | "Creating the redlines for sign off failed. Please try again" |
| Release package is ready | Response (release) package | "Release Package ready for download" |
| Release package failed | same | "Creating the Release Package failed. Please try again" |
| A fee override reason was given with the release package | same | The reason text, added as an extra comment (comment only, no bell entry) |

*Last, First* is the uploader's name as held in Keycloak (IDIR), or the first name alone
when there is no last name.

In the bell, the upload event is shown with the notification type **Records**; all the
package events use the type **PDFStitch**.

## Who is notified

For every event, the recipients are:

- the **IAO analyst** assigned to the request,
- the **ministry analyst** assigned to the ministry request, if any,
- every **active watcher** of the ministry request, and
- the **person who started the job** (the uploader or the person who requested the package).

Each person gets the notification once, even if they appear in several of these roles.
Unlike most other FOI notifications, the person who triggered the job is *not* left out:
they started it and are the one waiting for it.

Ministry team members who are not assigned or watching are not notified.

## Muting notifications for ministry users

Some ministries do not want their staff to receive these notifications for certain kinds of
request. The `MUTE_NOTIFICATION` setting holds those rules per ministry, for example:

```json
{
  "MCF": {
    "request_types": ["Personal"],
    "state_exceptions": ["Call For Records", "Ministry Sign Off"],
    "type_exceptions": ["Reply User Comments", "Tagged User Comments"]
  }
}
```

This reads: on **MCF** requests of type **Personal**, hide these notifications from members
of the ministry's team, **unless** the request is currently in **Call For Records** or
**Ministry Sign Off**. (`type_exceptions` lists notification types that are never muted; the
two shown are comment notifications, which this service does not create, so for this service
only the request type and state matter.)

Muting only applies to people who are members of the request's assigned ministry group in
Keycloak. IAO staff and anyone outside that group still get the notification. A muted
notification is stored but hidden, so it never appears in the person's bell. The system
comment is always written; it is not affected by muting.

The rules are part of the deployment configuration. Changing them needs a configuration
change and a restart, not a code release.

## When users see it

- **Comments** appear on the request as soon as the job finishes; refresh the request to see
  them.
- **Bell notifications** are written to the database immediately, but this service does not
  push them to open browsers. A user sees them the next time FOI Flow loads notifications:
  on page load, or at the header's automatic refresh, every 15 minutes.
- The bell shows notifications from the last 14 days (the request management API setting
  `FOI_NOTIFICATION_DAYS`).

## Known limitations

- **Failed uploads still say "uploaded".** The upload message does not distinguish success from
  failure. A batch that finished with errors still produces "A batch of records has been
  uploaded by ..."; users must check the Records tab for files in error.
- **No retry.** If a notification cannot be created (for example Keycloak or the database is
  unavailable at that moment), it is logged and skipped. Nobody is told, and it is not
  retried. The underlying package or upload is not affected; only the notification is lost.
- **The uploader must exist in Keycloak.** If the uploader's IDIR cannot be found, or has no
  first name, the upload notification and comment are not created.
- **Apostrophes are removed** from file names and from the fee override reason in the text
  (for example `O'Brien.pdf` is shown as `OBrien.pdf`).
- **Not real-time.** See "When users see it".

## Questions support is often asked

**"My release package is ready but I didn't get a notification."** Check that you are the IAO
or ministry assignee, a watcher, or the person who requested it; check whether your ministry
mutes notifications for this request type and state; then refresh the page or wait for the
15-minute refresh. If none of these explain it, ask a developer to check the service log for
that ministry request id.

**"The same notification appears twice."** Each finished job produces exactly one message. Two
identical notifications usually mean the job was run twice, or the service was restarted
part-way through handling a message (it then handles that message again).

**"Can we notify someone else, or send an email?"** Not today: recipients are fixed by the
rules above and there is no email channel. Both would be product changes to this service.
