// Built-in starting points only; no template is published automatically.
export const severityGuidance = {
  info: "General updates, release notes and upcoming changes.",
  warning: "Planned downtime or partially affected functionality.",
  critical: "Significant disruption requiring immediate attention.",
  success: "A previously reported issue has been resolved.",
};
export const announcementTemplates = [
  {label: "Planned maintenance", title: "Scheduled FOI FLOW maintenance", severity: "warning", message: "FOI FLOW will be unavailable during the scheduled maintenance window. Please save your work before maintenance begins."},
  {label: "Service disruption", title: "FOI FLOW service disruption", severity: "critical", message: "We are investigating an issue affecting [affected functionality]. Please [recommended action]. Next update: [time] PT."},
  {label: "Degraded performance", title: "FOI FLOW performance advisory", severity: "warning", message: "Some users may experience slower response times when using [affected functionality]. We are investigating the issue."},
  {label: "Service restored", title: "FOI FLOW service restored", severity: "success", message: "The issue affecting [affected functionality] has been resolved. Normal operations can resume."},
  {label: "Application update", title: "FOI FLOW application update", severity: "info", message: "An update to FOI FLOW is available. Please review the release notes for information about the changes."},
];
export const hasTemplatePlaceholders = (message) => /\[(affected functionality|recommended action|time)\]/.test(message);
