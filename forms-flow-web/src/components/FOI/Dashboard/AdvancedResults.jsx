import React, { useRef, useState } from "react";
import Grid from "@mui/material/Grid";
import Button from "@mui/material/Button";
import ExpandLess from "@mui/icons-material/ExpandLess";
import ExpandMore from "@mui/icons-material/ExpandMore";
import QueueHint from "./QueueHint";
import { StateEnum } from "../../../constants/FOI/statusEnum";

const searchLabels = new Map(Object.entries({
  requestdescription: "Description", rawrequest_num: "Raw request number", idnumber: "Request ID",
  axisrequest_number: "AXIS number", applicantname: "Applicant name", assigneename: "Assignee",
  ministryassigneename: "Assignee", subjectcode: "Subject code", oipc_number: "OIPC number",
  businessName: "Organization"
}));

// Summarize the applied query without duplicating applicant names or free text.
export function criteriaSummary(query) {
  if (!query) return "";
  const parts = [];
  const terms = query.keywords?.filter(term => typeof term === "string" ? term.trim() : Boolean(term)) || [];
  if (terms.length) parts.push(searchLabels.get(query.search) || "Keyword search");
  const state = query.requestState || [];
  if (state.length === 1) parts.push(Object.values(StateEnum).find(item => item.label === state[0])?.name || "1 state");
  if (state.length > 1) parts.push(state.length + " states");
  const type = query.requestType || [];
  if (type.length === 1) parts.push(({ general: "General", personal: "Personal",
    proactivedisclosure: "Proactive Disclosure" })[type[0]] || "1 type");
  if (type.length > 1) parts.push(type.length + " types");
  if (query.fromDate || query.toDate) parts.push("Date range");
  if (query.publicBodies?.length) parts.push(query.publicBodies.length === 1 ? "1 public body" : query.publicBodies.length + " public bodies");
  if (query.requestFlags?.length) parts.push("Flags");
  if (query.requestStatus?.length) parts.push("Status");
  return parts.join(" · ") || "All requests";
}

// This owner survives the keyed FOI MOD / AXIS grids. Keep the form mounted
// so a display-only change preserves draft fields and never submits a query.
export function AdvancedSearchLayout({ userDetail, SearchForm, Results }) {
  const [collapsed, setCollapsed] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const focusSource = useRef(false);
  const view = { collapsed, expanded, focusSource,
    toggleCriteria: () => setCollapsed(previous => !previous),
    toggleExpand: () => setExpanded(previous => !previous) };
  return <>
    <Grid item container xs={12} id="advanced-search-criteria" className="foi-queue-search-controls"
      style={collapsed || expanded ? { display: "none" } : undefined}>
      <SearchForm userDetail={userDetail} />
    </Grid>
    <Results userDetail={userDetail} resultsView={view} />
  </>;
}

function SourceButton({ id, label, count, active, onClick, view }) {
  const ref = useRef(null);
  React.useEffect(() => {
    if (view.focusSource.current && active) {
      view.focusSource.current = false;
      ref.current?.focus();
    }
  }, [active, view.focusSource]);
  return <button id={id} type="button" ref={ref} aria-pressed={active}
    onClick={() => {
      if (active) return;
      view.focusSource.current = true;
      onClick();
    }}>
    {label}{count != null && <span>{count.toLocaleString("en-CA")}</span>}
  </button>;
}

export function AdvancedResultsControls({ view, query, count, historicalCount, source, onSourceChange }) {
  const summary = criteriaSummary(query);
  return <>
    {onSourceChange ? (
      <div className="foi-results-sources" role="group" aria-label="Search results">
        <SourceButton id="advancedsearchresults" label="FOI MOD" count={count} view={view}
          active={source === "foimod"} onClick={() => onSourceChange("foimod")} />
        <SourceButton id="historicalsearchresults" label="Historical AXIS" count={historicalCount} view={view}
          active={source === "historicalsearchresults"} onClick={() => onSourceChange("historicalsearchresults")} />
      </div>
    ) : <h2 className="foi-results-title">Search results{count != null && " (" + count.toLocaleString("en-CA") + ")"}</h2>}
    {!view.expanded && <Button size="small" sx={{ color: "#38598a", textTransform: "none", fontWeight: 600 }}
      aria-controls="advanced-search-criteria" aria-expanded={!view.collapsed} onClick={view.toggleCriteria}
      endIcon={view.collapsed ? <ExpandMore /> : <ExpandLess />}>
      {view.collapsed ? "Show criteria" : "Hide criteria"}
    </Button>}
    {(view.collapsed || view.expanded) && summary && <QueueHint title={summary} onlyIfClipped>
      <span className="foi-criteria-summary" role="status">{summary}</span>
    </QueueHint>}
  </>;
}
