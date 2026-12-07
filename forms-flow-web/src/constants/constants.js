
//application details
export const APPLICATION_NAME =
  (window._env_ && window._env_.REACT_APP_APPLICATION_NAME) ||
  process.env.REACT_APP_APPLICATION_NAME ||
  "formsflow.ai";
//keycloak
export const Keycloak_Client =
  (window._env_ && window._env_.REACT_APP_KEYCLOAK_CLIENT) ||
  process.env.REACT_APP_KEYCLOAK_CLIENT ||
  "forms-flow-web";
export const KEYCLOAK_REALM =
  (window._env_ && window._env_.REACT_APP_KEYCLOAK_URL_REALM) ||
  process.env.REACT_APP_KEYCLOAK_URL_REALM ||
  "forms-flow-ai";
export const KEYCLOAK_URL =(window._env_ && window._env_.REACT_APP_KEYCLOAK_URL) || process.env.REACT_APP_KEYCLOAK_URL;
export const KEYCLOAK_AUTH_URL = `${KEYCLOAK_URL}/auth`;
export const ANONYMOUS_USER = "anonymous";
export const SESSION_SECURITY_KEY = (window._env_ && window._env_.REACT_APP_SESSION_SECURITY_KEY) || process.env.REACT_APP_SESSION_SECURITY_KEY;
//6 hour in milliseconds
export const SESSION_LIFETIME = 21600000;
export const SOCKETIO_CONNECT_URL =
  (window._env_ && window._env_.REACT_APP_SOCKETIO_CONNECT_URL) ||
  process.env.REACT_APP_SOCKETIO_CONNECT_URL;

export const SOCKETIO_RECONNECTION_DELAY =
  (window._env_ && window._env_.REACT_APP_SOCKETIO_RECONNECTION_DELAY) ||
  process.env.REACT_APP_SOCKETIO_RECONNECTION_DELAY;
  
export const SOCKETIO_RECONNECTION_DELAY_MAX =
  (window._env_ && window._env_.REACT_APP_SOCKETIO_RECONNECTION_DELAY_MAX) ||
  process.env.REACT_APP_SOCKETIO_RECONNECTION_DELAY_MAX;

export const FOI_FLOW_REPORTING_URL =  (window._env_ && window._env_.REACT_APP_FOI_FLOW_REPORTING_URL) ||
process.env.REACT_APP_FOI_FLOW_REPORTING_URL;
export const SOCKETIO_CONNECT_NONCE =
  (window._env_ && window._env_.REACT_APP_SOCKETIO_CONNECT_NONCE) ||
  process.env.REACT_APP_SOCKETIO_CONNECT_NONCE;

  export const FOI_FLOW_NEW_COMMENT_EXPIRY_IN_DAYS =  (window._env_ && window._env_.REACT_APP_FOI_FLOW_NEW_COMMENT_EXPIRY_IN_DAYS) ||
process.env.REACT_APP_FOI_FLOW_NEW_COMMENT_EXPIRY_IN_DAYS || 2;

// REACT_APP_OSS_S3_HOST is host[:port] (served over https) or a full URL such as
// http://host:port for local object storage without TLS.
const OSS_S3_HOST = window._env_?.REACT_APP_OSS_S3_HOST ||
process.env.REACT_APP_OSS_S3_HOST || "citz-foi-prod.objectstore.gov.bc.ca";

const OSS_S3_BASE_URL = OSS_S3_HOST.includes("://")
  ? OSS_S3_HOST.replace(/\/$/, "")
  : "https://" + OSS_S3_HOST;

export const OSS_S3_BUCKET_FULL_PATH = OSS_S3_BASE_URL + "/" + (window._env_?.REACT_APP_OSS_S3_FORMS_BUCKET ||
process.env.REACT_APP_OSS_S3_FORMS_BUCKET || "dev-forms-foirequests")

export const OSS_S3_CHUNK_SIZE =
  (window._env_ && window._env_.REACT_APP_OSS_S3_CHUNK_SIZE) ||
  process.env.REACT_APP_OSS_S3_CHUNK_SIZE || 104857600;

export const TOTAL_RECORDS_UPLOAD_LIMIT =
  (window._env_ && window._env_.REACT_APP_TOTAL_RECORDS_UPLOAD_LIMIT) ||
  process.env.REACT_APP_TOTAL_RECORDS_UPLOAD_LIMIT || 20480;


export const FOI_FFA_URL =  (window._env_ && window._env_.FOI_FFA_URL) ||
process.env.FOI_FFA_URL || "http://localhost:4000";

export const DOC_REVIEWER_WEB_URL = `${(window._env_ && window._env_.REACT_APP_DOCREVIEWER_WEB_URL) || process.env.REACT_APP_DOCREVIEWER_WEB_URL}`;

export const FOI_RECORD_FORMATS = `${(window._env_ && window._env_.REACT_APP_FOI_RECORD_FORMATS) || process.env.REACT_APP_FOI_RECORD_FORMATS || 'https://citz-foi-prod.objectstore.gov.bc.ca/records-upload-formats/dev/recordsuploadformats.json'}`;

export const RECORD_PROCESSING_HRS = (window._env_ && window._env_.REACT_APP_RECORD_PROCESSING_HRS) || process.env.REACT_APP_RECORD_PROCESSING_HRS || 4;

export const DISABLE_REDACT_WEBLINK = (window._env_ && window._env_.REACT_APP_DISABLE_REDACT_WEBLINK) || process.env.REACT_APP_DISABLE_REDACT_WEBLINK || 'false';
export const DISABLE_GATHERINGRECORDS_TAB = (window._env_ && window._env_.REACT_APP_DISABLE_GATHERINGRECORDS_TAB) || process.env.REACT_APP_DISABLE_GATHERINGRECORDS_TAB || 'false';

export const RECORD_DOWNLOAD_LIMIT = (window._env_ && window._env_.REACT_APP_RECORD_DOWNLOAD_LIMIT) || process.env.REACT_APP_RECORD_DOWNLOAD_LIMIT || 500;
export const RECORD_DOWNLOAD_SIZE_LIMIT = (window._env_ && window._env_.REACT_APP_RECORD_DOWNLOAD_SIZE_LIMIT) || process.env.REACT_APP_RECORD_DOWNLOAD_SIZE_LIMIT || 1073741824;
export const SKIP_OPENINFO_MINISTRIES = `${(window._env_ && window._env_.REACT_APP_SKIP_OPENINFO_MINISTRIES) || process.env.REACT_APP_SKIP_OPENINFO_MINISTRIES || 'CLB,HSA,IIO,MGC,OBC,TIC'}`;

export const SF_KEY = (window._env_ && window._env_.REACT_APP_SF_KEY) || process.env.REACT_APP_SF_KEY || '';
export const FOI_SOLR_API_BASE =  (window._env_ && window._env_.REACT_APP_FOI_SOLR_API_BASE) ||
process.env.REACT_APP_FOI_SOLR_API_BASE || "https://solr-fc7a67-dev.apps.gold.devops.gov.bc.ca";

export const SEARCH_KEYWORD_LIMIT =  (window._env_ && window._env_.REACT_APP_SEARCH_KEYWORD_LIMIT) ||
process.env.REACT_APP_SEARCH_KEYWORD_LIMIT || 10;

export const SOLR_DOC_SEARCH_LIMIT =  (window._env_ && window._env_.REACT_APP_SOLR_DOC_SEARCH_LIMIT) ||
process.env.REACT_APP_SOLR_DOC_SEARCH_LIMIT || 1000; 

export const SKIP_HEADERFOOTER_INSERT = `${(window._env_ && window._env_.REACT_APP_SKIP_HEADERFOOTER_INSERT) || process.env.REACT_APP_SKIP_HEADERFOOTER_INSERT || ''}`.split(',');
export const COMMUNITY_AND_HEALTH_MINISTRIES = (window._env_ && window._env_.REACT_APP_COMMUNITY_AND_HEALTH_MINISTRIES) ||
process.env.COMMUNITY_AND_HEALTH_MINISTRIES || ["HTH", "MSD", "PSE", "CAS", "OBC", "MGC", "CAF", "ECC", "INF"]; 
export const JUSTICE_TEAM_MINISTRIES = (window._env_ && window._env_.REACT_APP_JUSTICE_TEAM_MINISTRIES) ||
process.env.JUSTICE_TEAM_MINISTRIES || ["AG", "PSSG", "COR", "IIO", "OCC", "CLB", "GCP", "FIN", "TRAN", "TIC"]; 
export const INDUSTRY_TEAM_MINISTRIES = (window._env_ && window._env_.REACT_APP_ECONOMY_TEAM_MINISTRIES) ||
process.env.INDUSTRY_TEAM_MINISTRIES || ["OOP", "LDB", "PSA", "JED", "EDT", "TACS", "LBR", "HSG", "LHS", "CITZ", "AGR"];
export const RESOURCE_TEAM_MINISTRIES = (window._env_ && window._env_.REACT_APP_ECONOMY_TEAM_MINISTRIES) ||
process.env.RESOURCE_TEAM_MINISTRIES || ["MCM", "WLR", "FOR", "ECS", "EMP", "ENV", "EAO", "EMC", "DAS", "IRR"];
