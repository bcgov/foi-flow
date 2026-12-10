import React, {useEffect, useRef, useState} from "react";
import {Link, Prompt} from "react-router-dom";
import CheckCircleOutlineIcon from "@mui/icons-material/CheckCircleOutline";
import ErrorOutlineIcon from "@mui/icons-material/ErrorOutline";
import InfoOutlinedIcon from "@mui/icons-material/InfoOutlined";
import WarningAmberIcon from "@mui/icons-material/WarningAmber";
import AnnouncementBanner from "../../Announcements/AnnouncementBanner";
import {announcementClient, announcementError, usingLocalAnnouncementApi} from "../../../../apiManager/services/FOI/foiAnnouncementServices";
import {createDuplicateEditor, createEditor, createPublicationSettings, preparePublication, displayPacific, isAnnouncementAdmin, lifecycle, PUBLICATION_DURATIONS} from "./announcementAdminUtils";
import {announcementTemplates, severityGuidance, hasTemplatePlaceholders} from "./announcementTemplates";
import AnnouncementDeliveryStatus from "./AnnouncementDeliveryStatus";
import "./announcementAdmin.scss";

const severityLabels = {info: "Information", warning: "Warning", critical: "Critical", success: "Service restored"};
const severityIcons = {info: InfoOutlinedIcon, warning: WarningAmberIcon, critical: ErrorOutlineIcon, success: CheckCircleOutlineIcon};
function SeverityLabel({severity}) {
  const known = Object.hasOwn(severityLabels, severity);
  const Icon = known ? severityIcons[severity] : InfoOutlinedIcon;
  return <span className={`announcement-table-severity announcement-table-severity--${known ? severity : "info"}`}><Icon aria-hidden="true" focusable="false"/>{known ? severityLabels[severity] : "Unknown"}</span>;
}
const statusLabel = (status) => status.charAt(0).toUpperCase() + status.slice(1);
const FILTERS = [["current", "Current"], ["active", "Active"], ["scheduled", "Scheduled"], ["draft", "Drafts"], ["history", "History"], ["all", "All"]];
const durationLabel = (minutes) => ({30: "30 minutes", 60: "1 hour", 240: "4 hours", 1440: "24 hours"}[minutes]);
const previewOf = (form) => ({...form, id: "preview", source: "admin", title: form.title || "Announcement title", message: form.message || "Announcement message"});
const focusPanel = (ref) => { ref.current?.focus(); ref.current?.scrollIntoView?.({block: "nearest"}); };

const ACTION_LABELS = {
  publish: {heading: "Publish announcement?", confirm: "Confirm publish", success: "Announcement published."},
  update: {heading: "Update published announcement?", confirm: "Update live announcement", success: "Published announcement updated."},
  withdraw: {heading: "Withdraw announcement?", confirm: "Confirm withdrawal", success: "Announcement withdrawn."},
};

function confirmationDescription({row, action, publication}) {
  if (action === "withdraw") return "This removes the announcement from the active feed. Its history is retained.";
  if (publication?.mode !== "immediate") return `Visible during ${displayPacific(row.startsAt)} – ${displayPacific(row.expiresAt)}.`;
  if (publication.durationMinutes) return `Starts on confirmation; expires after ${durationLabel(publication.durationMinutes)}.`;
  return `Starts on confirmation; expires ${displayPacific(row.expiresAt)}.`;
}

function AnnouncementConfirmation({confirmation, busy, editor, headingRef, transition, cancel}) {
  const {row, action} = confirmation;
  return (
    <section className="announcement-editor" aria-label="Confirm announcement action">
      <h2 ref={headingRef} tabIndex={-1}>{ACTION_LABELS[action].heading}</h2>
      <p><strong>Audience:</strong> All eligible FOI FLOW users.</p>
      <AnnouncementBanner announcements={[previewOf(row)]}/>
      {row.linkUrl && <p className="announcement-url">Link destination: {row.linkUrl}</p>}
      <p>{confirmationDescription(confirmation)}</p>
      <div className="announcement-actions">
        <button type="button" className="announcement-primary" disabled={busy} onClick={transition}>{ACTION_LABELS[action].confirm}</button>
        <button type="button" disabled={busy} onClick={cancel}>{editor ? "Back to editor" : "Cancel"}</button>
      </div>
    </section>
  );
}

function pageLabel(total, offset, length) {
  if (total === null) return `Page ${Math.floor(offset / 20) + 1}`;
  return `${length ? offset + 1 : 0}–${offset + length} of ${total}`;
}

function AnnouncementEditor({editor, confirmation, busy, timing, editorHeading, save, review, cancelEditor, applyTemplate, updateField, changeTiming}) {
  return (
    <section hidden={!!confirmation} className="announcement-editor" aria-label="Announcement editor">
      <h2 ref={editorHeading} tabIndex={-1}>{editor.original ? "Edit announcement" : "New announcement"}</h2>
      {editor.original?.status === "published" && <p className="announcement-local-note">Confirming an update to a published announcement changes its live or scheduled content.</p>}
      <form onSubmit={save}>
        <fieldset disabled={busy || !!confirmation}>
          {!editor.original && <div className="announcement-templates"><label htmlFor="announcement-template">Start from a template (optional)</label><select id="announcement-template" value="" onChange={event => applyTemplate(event.target.value)}><option value="">Choose a template</option>{announcementTemplates.map((template, index) => <option key={template.label} value={index}>{template.label}</option>)}</select><small>Templates are editable starting points. Replace any placeholders before publishing.</small></div>}
          <label htmlFor="announcement-title">Title</label>
          <input id="announcement-title" name="title" required maxLength={120} value={editor.form.title} onChange={updateField}/>
          <small>{editor.form.title.length}/120 characters</small>
          <label htmlFor="announcement-message">Message</label>
          <textarea id="announcement-message" name="message" required maxLength={1000} rows={4} value={editor.form.message} onChange={updateField}/>
          <small>{editor.form.message.length}/1,000 characters · State what is affected, what users should do, and when to expect an update.</small>
          <fieldset className="announcement-severity-group">
            <legend>Severity</legend>
            <div className="announcement-severity-options">
              {Object.entries(severityLabels).map(([value, label]) => (
                <label key={value} className={`announcement-severity-option announcement-severity-option--${value}`}>
                  <input type="radio" aria-label={label} aria-describedby={`severity-hint-${value}`} name="severity" value={value} checked={editor.form.severity === value} onChange={updateField}/>
                  <span><strong>{label}</strong><small id={`severity-hint-${value}`}>{severityGuidance[value]}</small></span>
                </label>
              ))}
            </div>
          </fieldset>
          <fieldset className="announcement-link-fields">
            <legend>Hyperlink (optional)</legend>
            <label htmlFor="announcement-link-text">Link display text</label>
            <input id="announcement-link-text" name="linkText" maxLength={120} placeholder="View more information" value={editor.form.linkText} onChange={updateField}/>
            <label htmlFor="announcement-link-url">Link URL</label>
            <input id="announcement-link-url" name="linkUrl" type="url" maxLength={2048} placeholder="https://..." value={editor.form.linkUrl} onChange={updateField}/>
            <small>Provide both fields or leave both blank. Use an HTTPS address; links open in a new tab.</small>
          </fieldset>
          {editor.original?.status !== "published" && <fieldset className="announcement-timing">
            <legend>Publication settings</legend>
            <div className="announcement-radio-list">
              <label><input type="radio" name="timingMode" checked={timing.mode === "immediate"} onChange={() => changeTiming("mode", "immediate")}/> Immediately upon publication</label>
              <label><input type="radio" name="timingMode" checked={timing.mode === "scheduled"} onChange={() => changeTiming("mode", "scheduled")}/> Schedule for later</label>
            </div>
            <fieldset className="announcement-duration-group">
              <legend>Display duration</legend>
              <div className="announcement-radio-list">
              {PUBLICATION_DURATIONS.map(minutes => <label key={minutes}><input type="radio" name="duration" checked={timing.duration === String(minutes)} onChange={() => changeTiming("duration", String(minutes))}/>{durationLabel(minutes)}</label>)}
              <label><input type="radio" name="duration" checked={timing.duration === "custom"} onChange={() => changeTiming("duration", "custom")}/> Custom expiration</label>
              </div>
            </fieldset>
            <small>{timing.mode === "immediate" ? "Immediate publication starts when the server confirms publication, not when you open this editor." : "Choose a future start time."} Saving a draft records proposed dates; confirm the timing again when publishing.</small>
          </fieldset>}
          <div className="announcement-date-fields">
            {(editor.original?.status === "published" || timing.mode === "scheduled") && <div><label htmlFor="announcement-start">Publication start (Pacific Time)</label><input id="announcement-start" name="startsAt" type="datetime-local" required value={editor.form.startsAt} onChange={updateField}/></div>}
            {(editor.original?.status === "published" || timing.duration === "custom") && <div><label htmlFor="announcement-end">Expiration (Pacific Time)</label><input id="announcement-end" name="expiresAt" type="datetime-local" required value={editor.form.expiresAt} onChange={updateField}/></div>}
          </div>
          <small>Times use America/Vancouver and are stored in UTC. Ambiguous clock-change times must be adjusted.</small>
          <h3>Preview</h3>
          <AnnouncementBanner announcements={[{id: "preview", source: "admin", severity: editor.form.severity, title: editor.form.title || "Announcement title", message: editor.form.message || "Announcement message", linkText: editor.form.linkText, linkUrl: editor.form.linkUrl}]}/>
          <div className="announcement-actions">
            <button type="submit" className={editor.original?.status === "published" ? "announcement-primary" : undefined}>{editor.original?.status === "published" ? "Review live update" : "Save draft"}</button>
            {editor.original?.status !== "published" && <button type="button" className="announcement-primary" onClick={review}>Review and publish</button>}
            <button type="button" onClick={cancelEditor}>Cancel</button>
          </div>
        </fieldset>
      </form>
    </section>
  );
}

function AnnouncementRow({row, now, disabled, view, startEditor, withdraw, duplicate, openHistory}) {
  const status = lifecycle(row, now);
  return <tr key={row.id}>
  <td><strong>{row.title}</strong><small>Revision {row.version} · Updated {displayPacific(row.updatedAt)}</small></td>
  <td><SeverityLabel severity={row.severity}/></td><td><span className={`announcement-status announcement-status--${status}`}>{statusLabel(status)}</span></td>
  <td>{displayPacific(row.startsAt)}<small>to {displayPacific(row.expiresAt)}</small>{status === "draft" && <small>{Date.parse(row.expiresAt) <= now ? "Proposed window expired; choose new publication timing." : "Proposed window; confirm when publishing."}</small>}</td>
  <td><div className="announcement-row-actions"><button type="button" disabled={disabled} onClick={event => view(row, event)} aria-label={`View ${row.title}`}>View</button>
    {!["withdrawn", "expired"].includes(status) && <button type="button" disabled={disabled} onClick={event => startEditor(row, event)} aria-label={`Edit ${row.title}`}>Edit</button>}
    {status === "draft" && <button type="button" disabled={disabled} onClick={event => startEditor(row, event)} aria-label={`Publish ${row.title}`}>Publish</button>}
    {["active", "scheduled"].includes(status) && <button type="button" disabled={disabled} onClick={event => withdraw(row, event)} aria-label={`Withdraw ${row.title}`}>Withdraw</button>}
    <button type="button" disabled={disabled} onClick={event => duplicate(row, event)} aria-label={`Duplicate ${row.title}`}>Duplicate</button>
    <button type="button" disabled={disabled} onClick={event => openHistory(row, event)} aria-label={`History for ${row.title}`}>History</button>
  </div></td>
</tr>;
}

const AnnouncementAdmin = ({userDetail, client = announcementClient}) => {
  const authorized = isAnnouncementAdmin(userDetail);
  const [rows, setRows] = useState([]);
  const [loaded, setLoaded] = useState(false);
  const [offset, setOffset] = useState(0);
  const [nextOffset, setNextOffset] = useState(null);
  const [total, setTotal] = useState(null);
  const [counts, setCounts] = useState(null);
  const [filters, setFilters] = useState({status: "current", severity: "all", search: "", sort: "updated"});
  const [searchInput, setSearchInput] = useState("");
  const [details, setDetails] = useState(null);
  const [refresh, setRefresh] = useState(0);
  const [loading, setLoading] = useState(true);
  const [working, setWorking] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [editor, setEditor] = useState(null);
  const [history, setHistory] = useState(null);
  const [confirmation, setConfirmation] = useState(null);
  const [now, setNow] = useState(Date.now());
  const mounted = useRef(false);
  const locked = useRef(false);
  const editorHeading = useRef(null);
  const confirmationHeading = useRef(null);
  const detailHeading = useRef(null);
  const historyHeading = useRef(null);
  const errorRef = useRef(null);
  const returnFocus = useRef(null);
  const newButton = useRef(null);
  const listHeading = useRef(null);
  const [initialForm, setInitialForm] = useState(null);
  const [timing, setTiming] = useState({mode: "immediate", duration: "60"});
  const [initialTiming, setInitialTiming] = useState(null);
  const [conflict, setConflict] = useState(null);
  const dirty = !!editor && (JSON.stringify(editor.form) !== JSON.stringify(initialForm) || JSON.stringify(timing) !== JSON.stringify(initialTiming));
  const returnToAction = () => window.requestAnimationFrame(() => {
    if (returnFocus.current?.isConnected && !returnFocus.current.disabled) returnFocus.current.focus();
    else if (newButton.current && !newButton.current.disabled) newButton.current.focus();
    else listHeading.current?.focus();
  });
  const editorOpen = !!editor && !confirmation;
  useEffect(() => { if (editorOpen) focusPanel(editorHeading); }, [editorOpen]);
  useEffect(() => { if (confirmation) focusPanel(confirmationHeading); }, [confirmation]);
  useEffect(() => { if (details) focusPanel(detailHeading); }, [details]);
  useEffect(() => { if (history) focusPanel(historyHeading); }, [history]);
  useEffect(() => { if (error) focusPanel(errorRef); }, [error]);
  useEffect(() => {
    if (!dirty) return undefined;
    const warn = (event) => { event.preventDefault(); event.returnValue = ""; };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  useEffect(() => {
    mounted.current = true;
    const timer = window.setInterval(() => setNow(Date.now()), 15000);
    return () => { mounted.current = false; window.clearInterval(timer); };
  }, []);

  useEffect(() => {
    if (!authorized) return undefined;
    let cancelled = false;
    setLoading(true);
    setError("");
    client.list(offset, filters).then((data) => {
      if (cancelled) return;
      if (!Array.isArray(data?.announcements)) throw new Error("Invalid announcement response.");
      setRows(data.announcements);
      setNextOffset(data.nextOffset ?? null);
      setTotal(Number.isSafeInteger(data.total) ? data.total : null);
      setCounts(data.counts || null);
      if (!data.announcements.length && offset > 0 && Number.isSafeInteger(data.total)) {
        setOffset(Math.max(0, Math.floor(Math.max(0, data.total - 1) / 20) * 20));
      }
      setLoaded(true);
      setNow(Date.now());
    }).catch((err) => {
      if (!cancelled) { setLoaded(false); setCounts(null); setTotal(null); setNextOffset(null); setError(announcementError(err)); }
    }).finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [authorized, client, offset, refresh, filters]);

  const busy = loading || working;
  const openEditor = (row, form, event) => {
    returnFocus.current = event?.currentTarget || document.activeElement;
    setError(""); setNotice(""); setHistory(null); setDetails(null); setConfirmation(null); setConflict(null);
    const settings = createPublicationSettings(row);
    setEditor({original: row, form}); setInitialForm(form);
    setTiming(settings); setInitialTiming(settings);
  };
  const startEditor = (row, event) => openEditor(row, createEditor(row), event);
  const duplicate = (row, event) => openEditor(null, createDuplicateEditor(row), event);
  const cancelEditor = () => {
    if (dirty && !window.confirm("Discard your unsaved announcement changes?")) return;
    setEditor(null); setConfirmation(null); setConflict(null); setError(""); returnToAction();
  };
  const changeFilter = (key, value) => { setOffset(0); setFilters(previous => ({...previous, [key]: value})); setDetails(null); setHistory(null); };
  const applyTemplate = (index) => {
    if (index === "") return;
    const template = announcementTemplates[index];
    if (!template) return;
    if ((editor.form.title.trim() || editor.form.message.trim()) && !window.confirm("Replace the title, message and severity with this template?")) return;
    const {title, message, severity} = template;
    setEditor(previous => ({...previous, form: {...previous.form, title, message, severity}}));
  };
  const updateField = (event) => {
    const {name, value} = event.target;
    setEditor((previous) => ({...previous, form: {...previous.form, [name]: value}}));
  };
  const reload = () => { setOffset(0); setRefresh((value) => value + 1); };
  const perform = async (operation) => {
    if (locked.current || busy || !authorized) return;
    locked.current = true;
    setWorking(true); setError(""); setNotice("");
    try { await operation(); }
    catch (err) {
      if (mounted.current) {
        setError(announcementError(err));
        if (err?.response?.status === 409 && editor?.original) setConflict(editor.original.id);
      }
    }
    finally { locked.current = false; if (mounted.current) setWorking(false); }
  };
  const prepare = (publishing) => {
    if (publishing && hasTemplatePlaceholders(editor.form.message)) throw new Error("Replace the template placeholders before publishing.");
    return preparePublication(editor.form, editor.original, timing, Date.now(), publishing);
  };
  const complete = (message) => {
    if (!mounted.current) return;
    setEditor(null); setConfirmation(null); setConflict(null); setNotice(message); reload(); returnToAction();
  };
  const save = (event) => {
    event.preventDefault();
    if (!editor || busy) return;
    let prepared;
    try { prepared = prepare(false); }
    catch (err) { setError(err.message); return; }
    if (editor.original?.status === "published") {
      if (Date.parse(prepared.payload.expiresAt) <= Date.now()) {setError("Choose a future expiration for this published announcement."); return;}
      if (hasTemplatePlaceholders(editor.form.message)) {setError("Replace the template placeholders before updating."); return;}
      setConfirmation({action: "update", row: prepared.payload}); return;
    }
    void perform(async () => {
      if (editor.original) await client.edit(editor.original.id, editor.original.version, prepared.payload);
      else await client.create(prepared.payload);
      complete("Draft saved. Publish it when ready.");
    });
  };
  const review = (event) => {
    if (event.currentTarget.form?.reportValidity && !event.currentTarget.form.reportValidity()) return;
    try {
      const prepared = prepare(true);
      setError(""); setConfirmation({action: "publish", row: prepared.payload, publication: prepared.publication});
    } catch (err) { setError(err.message); }
  };
  const transition = () => {
    if (!confirmation) return;
    const {row, action, publication} = confirmation;
    if (action === "withdraw" && Date.parse(row.expiresAt) <= Date.now()) {
      setConfirmation(null); reload(); setNotice("The announcement has already expired."); return;
    }
    void perform(async () => {
      if (action === "publish") {
        if (editor.original) await client.publish(editor.original.id, editor.original.version, {payload: row, publication});
        else await client.createPublished(row, publication);
      } else if (action === "update") {
        await client.edit(editor.original.id, editor.original.version, row);
      } else await client.withdraw(row.id, row.version);
      complete(ACTION_LABELS[action].success);
    });
  };
  const openLatest = () => {
    void perform(async () => {
      const data = await client.get(conflict);
      if (!mounted.current) return;
      setDetails(data);
      setConfirmation(null);
      setNotice("Your editor is preserved. Compare the latest revision below before deciding whether to use it as the base for your changes.");
    });
  };
  const openHistory = (row, event) => {
    returnFocus.current = event?.currentTarget || document.activeElement;
    setDetails(null);
    void perform(async () => {
      const data = await client.history(row.id);
      if (!Array.isArray(data?.history)) throw new Error("Invalid history response.");
      if (mounted.current) { setHistory({title: row.title, entries: data.history}); setEditor(null); setConfirmation(null); }
    });
  };
  const confirmWithdrawal = (row, event) => {
    returnFocus.current = event.currentTarget;
    setHistory(null); setDetails(null); setConfirmation({row, action: "withdraw"});
  };
  const view = (row, event) => {returnFocus.current = event.currentTarget; setHistory(null); setDetails(row);};
  const closeDetails = () => {setDetails(null); if (editor) focusPanel(editorHeading); else returnToAction();};
  const canRebase = editor && details && conflict === details.id && editor.original?.status === details.status && !["expired", "withdrawn"].includes(lifecycle(details, now));
  const useLatest = () => {
    if (!canRebase || !window.confirm("Use the latest revision as the base? Your edited content is preserved and will replace its fields if you confirm the next save or publication.")) return;
    setEditor(previous => ({...previous, original: details}));
    setInitialForm(createEditor(details)); setInitialTiming(createPublicationSettings(details));
    setDetails(null); setConflict(null); setError("");
    setNotice("Latest revision selected. Review your edits before saving or publishing.");
    focusPanel(editorHeading);
  };
  const changeTiming = (key, value) => setTiming(previous => ({...previous, [key]: value}));
  const filtersDisabled = busy || !!editor || !!confirmation;
  // Status filters are evaluated on the server. Refresh periodically when idle so
  // scheduled/expired records move between views without discarding editor text.
  useEffect(() => {
    if (!authorized || editor || confirmation || details || history || working) return undefined;
    const timer = window.setInterval(() => setRefresh(value => value + 1), 60000);
    return () => window.clearInterval(timer);
  }, [authorized, editor, confirmation, details, history, working]);

  if (!authorized) return <main className="foi-announcement-admin"><h1>Service Announcements</h1><p role="alert">FOI Admin access is required.</p><Link to="/foi/dashboard">Return to dashboard</Link></main>;

  return (
    <main className="foi-announcement-admin">
      <div className="foi-announcement-admin__panel">
        <Prompt when={dirty} message="Discard your unsaved announcement changes?"/>
        <Link to="/foi/admin">Back to Admin Dashboard</Link>
        <div className="foi-announcement-admin__heading">
          <div><h1>Service Announcements</h1><p>Manage operational notices displayed to FOI FLOW users.</p></div>
          <button type="button" className="announcement-primary" disabled={busy || !!editor || !!confirmation} ref={newButton} onClick={(event) => startEditor(null, event)}>New announcement</button>
        </div>
        {usingLocalAnnouncementApi && <p className="announcement-local-note"><strong>Local development only.</strong> Changes use a disposable announcement database, not the existing FOI backend. Published local announcements are delivered to the shared banner.</p>}
        {error && <div role="alert" ref={errorRef} tabIndex={-1} className="announcement-error">{error}{conflict && <div><button type="button" disabled={busy} onClick={openLatest}>View latest revision</button></div>}</div>}
        {notice && <output className="announcement-notice">{notice}</output>}
        {editor && <AnnouncementEditor editor={editor} confirmation={confirmation} busy={busy} timing={timing} editorHeading={editorHeading}
          save={save} review={review} cancelEditor={cancelEditor} applyTemplate={applyTemplate} updateField={updateField} changeTiming={changeTiming}/>}
        {confirmation && <AnnouncementConfirmation confirmation={confirmation} busy={busy} editor={editor} headingRef={confirmationHeading}
          transition={transition} cancel={() => {setConfirmation(null); setError(""); if (!editor) returnToAction();}}/>}
        {details && <section className="announcement-editor" aria-label="Announcement details"><div className="announcement-list-heading"><h2 ref={detailHeading} tabIndex={-1}>Announcement details</h2><button type="button" onClick={closeDetails}>Close details</button></div><AnnouncementBanner announcements={[previewOf(details)]}/><p>{statusLabel(lifecycle(details, now))} · Revision {details.version} · {displayPacific(details.startsAt)} to {displayPacific(details.expiresAt)}</p>{details.linkUrl && <p className="announcement-url">Link destination: {details.linkUrl}</p>}{canRebase && <button type="button" onClick={useLatest}>Use latest revision as base</button>}{editor && conflict === details.id && !canRebase && <p>The announcement lifecycle changed. Your edits are preserved; do not overwrite this record.</p>}</section>}
        <AnnouncementDeliveryStatus client={client}/>
        <div className="announcement-list-heading"><h2 ref={listHeading} tabIndex={-1}>Announcements</h2><button type="button" disabled={filtersDisabled} onClick={reload}>Reload list</button></div>
        {counts && <div className="announcement-counts" aria-label="Announcement counts">{[["active", "Active"], ["scheduled", "Scheduled"], ["draft", "Drafts"]].map(([key, label]) => <button key={key} type="button" disabled={filtersDisabled} aria-label={`${label}: ${counts[key] ?? 0} matching announcements`} aria-pressed={filters.status === key} onClick={() => changeFilter("status", key)}><span>{label}</span><strong>{counts[key] ?? 0}</strong></button>)}</div>}
        <fieldset aria-label="Filter by status" className="announcement-filter-tabs">{FILTERS.map(([value, label]) => <button key={value} type="button" disabled={filtersDisabled} aria-pressed={filters.status === value} onClick={() => changeFilter("status", value)}>{label}</button>)}</fieldset>
        <form className="announcement-filters" onSubmit={event => {event.preventDefault(); if (!filtersDisabled) changeFilter("search", searchInput.trim());}}>
          <div><label htmlFor="announcement-search">Search announcements</label><div className="announcement-search-row"><input id="announcement-search" value={searchInput} maxLength={120} disabled={filtersDisabled} onChange={event => setSearchInput(event.target.value)} placeholder="Title or message"/><button type="submit" disabled={filtersDisabled}>Search</button><button type="button" disabled={filtersDisabled} onClick={() => {setSearchInput(""); changeFilter("search", "");}}>Clear</button></div></div>
          <div><label htmlFor="announcement-filter-severity">Filter by severity</label><select id="announcement-filter-severity" value={filters.severity} disabled={filtersDisabled} onChange={event => changeFilter("severity", event.target.value)}><option value="all">All severities</option>{Object.entries(severityLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></div>
          <div><label htmlFor="announcement-sort">Sort by</label><select id="announcement-sort" value={filters.sort} disabled={filtersDisabled} onChange={event => changeFilter("sort", event.target.value)}><option value="updated">Last updated</option><option value="title">Title (A–Z)</option><option value="start">Publication start</option><option value="expiry">Expiration</option></select></div>
        </form>
        {loading && <output className="announcement-loading">Loading announcements…</output>}
        {!loading && loaded && rows.length === 0 && <p>No announcements on this page.</p>}
        {loaded && rows.length > 0 && <div className="announcement-table-scroll"><table>
          <thead><tr><th scope="col">Announcement</th><th scope="col">Severity</th><th scope="col">Status</th><th scope="col">Publication window (PT)</th><th scope="col">Actions</th></tr></thead>
          <tbody>{rows.map(row => <AnnouncementRow key={row.id} row={row} now={now} disabled={filtersDisabled}
            view={view} startEditor={startEditor} withdraw={confirmWithdrawal} duplicate={duplicate} openHistory={openHistory}/>)}</tbody>
        </table></div>}
        <div className="announcement-actions"><button type="button" disabled={busy || !!editor || !!confirmation || offset === 0} onClick={() => setOffset(Math.max(0, offset - 20))}>Previous</button><span>{pageLabel(total, offset, rows.length)}</span><button type="button" disabled={busy || !!editor || !!confirmation || !loaded || nextOffset === null} onClick={() => setOffset(nextOffset)}>Next</button></div>
        {history && <section className="announcement-editor" aria-label="Announcement revision history"><div className="announcement-list-heading"><h2 ref={historyHeading} tabIndex={-1}>History — {history.title}</h2><button type="button" onClick={() => {setHistory(null); returnToAction();}}>Close history</button></div>
          {history.entries.map((entry) => <details key={entry.version} className="announcement-history"><summary>Revision {entry.version} · {statusLabel(entry.action)} · {entry.actor} · {displayPacific(entry.changedAt)}</summary><dl><dt>Title</dt><dd>{entry.snapshot.title}</dd><dt>Message</dt><dd className="announcement-history-message">{entry.snapshot.message}</dd>{entry.snapshot.linkUrl && <><dt>Link display text</dt><dd>{entry.snapshot.linkText}</dd><dt>Link URL</dt><dd>{entry.snapshot.linkUrl}</dd></>}<dt>Severity</dt><dd>{severityLabels[entry.snapshot.severity]}</dd><dt>Status</dt><dd>{entry.snapshot.status}</dd><dt>Publication window</dt><dd>{displayPacific(entry.snapshot.startsAt)} – {displayPacific(entry.snapshot.expiresAt)}</dd></dl></details>)}
        </section>}
      </div>
    </main>
  );
};

export default AnnouncementAdmin;
