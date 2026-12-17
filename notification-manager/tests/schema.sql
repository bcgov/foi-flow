-- Only the foidb tables and columns this service uses; column types match foidb.
CREATE TABLE "NotificationTypes" (notificationtypeid serial PRIMARY KEY, name varchar(100) NOT NULL, isactive bool NOT NULL, notificationtypelabel varchar(50) NOT NULL);
CREATE TABLE "NotificationUserTypes" (notificationusertypeid serial PRIMARY KEY, name varchar(100) NOT NULL, isactive bool NOT NULL, notificationusertypelabel varchar(50) NOT NULL);
CREATE TABLE "OperatingTeams" (teamid serial PRIMARY KEY, name varchar(255) NOT NULL, type varchar(100) NOT NULL);
CREATE TABLE "ProgramAreas" (programareaid serial PRIMARY KEY, bcgovcode varchar(30));
CREATE TABLE "FOIRequestStatuses" (requeststatusid serial PRIMARY KEY, name varchar(100) NOT NULL);
CREATE TABLE "FOIRequests" (foirequestid int, version int, requesttype varchar(15) NOT NULL, PRIMARY KEY (foirequestid, version));
CREATE TABLE "FOIMinistryRequests" (foiministryrequestid int, version int, filenumber varchar(50) NOT NULL, axisrequestid varchar(120), assignedto varchar(120), assignedministryperson varchar(120), assignedministrygroup varchar(120), programareaid int, requeststatusid int, foirequest_id int, foirequestversion_id int, PRIMARY KEY (foiministryrequestid, version));
CREATE TABLE "FOIRequestWatchers" (watcherid serial PRIMARY KEY, ministryrequestid int, watchedbygroup varchar(250), watchedby varchar(120) NOT NULL, created_at timestamp, isactive bool NOT NULL);
CREATE TABLE "FOIRequestComments" (commentid serial, parentcommentid int, ministryrequestid int NOT NULL, version int, comment text, created_at timestamp, createdby varchar(120), isactive bool NOT NULL, commenttypeid int NOT NULL, taggedusers json, commentsversion int NOT NULL, PRIMARY KEY (commentid, commentsversion));
CREATE TABLE "FOIRequestNotifications" (notificationid serial PRIMARY KEY, notification jsonb, notificationtypeid int, notificationtypelabel varchar(50) NOT NULL, requestid int, version int, idnumber varchar(50) NOT NULL, axisnumber varchar(50), foirequestid int NOT NULL, created_at timestamp, createdby varchar(120));
CREATE TABLE "FOIRequestNotificationUsers" (notificationuserid serial PRIMARY KEY, notificationid int NOT NULL REFERENCES "FOIRequestNotifications", userid varchar(100) NOT NULL, notificationusertypeid int NOT NULL, notificationusertypelabel varchar(50), created_at timestamp, createdby varchar(120), isdeleted bool NOT NULL);

INSERT INTO "NotificationTypes" (name, isactive, notificationtypelabel) VALUES ('Records', true, 'records'), ('PDFStitch', true, 'pdfstitch');
INSERT INTO "NotificationUserTypes" (name, isactive, notificationusertypelabel) VALUES ('Watcher', true, 'watcher'), ('Assignee', true, 'assignee');
INSERT INTO "OperatingTeams" (name, type) VALUES ('EDU Ministry Team', 'ministry'), ('MCF Ministry Team', 'ministry');
INSERT INTO "ProgramAreas" (bcgovcode) VALUES ('EDUC'), ('MCF');
INSERT INTO "FOIRequestStatuses" (name) VALUES ('Open');
INSERT INTO "FOIRequests" VALUES (1, 1, 'general'), (2, 1, 'personal');
INSERT INTO "FOIMinistryRequests" VALUES
  (1, 1, 'EDU-1', 'EDU-2026-1', 'iao@idir', 'edu@idir', 'EDU Ministry Team', 1, 1, 1, 1),
  (1, 2, 'EDU-1', 'EDU-2026-1', 'iao@idir', 'edu@idir', 'EDU Ministry Team', 1, 1, 1, 1),
  (2, 1, 'MCF-2', 'MCF-2026-2', 'iao@idir', 'mcf@idir', 'MCF Ministry Team', 2, 1, 2, 1);
INSERT INTO "FOIRequestWatchers" (ministryrequestid, watchedbygroup, watchedby, created_at, isactive) VALUES
  (1, 'Intake Team', 'watcher@idir', now(), true),
  (1, 'Intake Team', 'former@idir', now() - interval '1 hour', true),
  (1, 'Intake Team', 'former@idir', now(), false);
