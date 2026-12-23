import React, { useLayoutEffect, useMemo, useRef, useState } from "react";
import { useQueueViewSetting } from "./useQueueViewSetting";
import Box from "@mui/material/Box";
import "./queueFilters.scss";
import Button from "@mui/material/Button";
import Checkbox from "@mui/material/Checkbox";
import FormControlLabel from "@mui/material/FormControlLabel";
import Popover from "@mui/material/Popover";
import FilterList from "@mui/icons-material/FilterList";
import QueueHint from "./QueueHint";
import { activeFlags, pickFlags, queueFlags } from "../../../constants/FOI/queueFlags";
import { StateEnum } from "../../../constants/FOI/statusEnum";

const states = [...new Set(Object.entries(StateEnum)
  .filter(([key]) => key.toLowerCase() !== "callforrecordsoverdue")
  .map(([, value]) => value?.name)
  .filter(Boolean))].sort((a, b) => a.localeCompare(b));
const types = ["General", "Personal", "Proactive Disclosure"];
const empty = { states: [], types: [] };
const control = { textTransform: "none", whiteSpace: "nowrap", fontWeight: 600, minHeight: 32 };
const blue = { ...control, color: "#38598A", borderColor: "#38598A" };

function SelectionGroup({ label, options, selected, onChange, searchable }) {
  const [search, setSearch] = useState("");
  const term = search.trim().toLowerCase();
  const matches = options.filter(option => option.toLowerCase().includes(term));
  const allChecked = matches.every(option => selected.includes(option));
  const toggle = values => {
    // Searching narrows the controls, never the applied queue or the hidden choices.
    const clear = values.every(option => selected.includes(option));
    onChange(options.filter(option => values.includes(option) ? !clear : selected.includes(option)));
  };
  return (
    <section className="foi-filter-group" role="group" aria-label={label}>
      <div className="foi-filter-heading">
        <strong>{label}</strong>
        <Button size="small" sx={blue} disabled={!matches.length} onClick={() => toggle(matches)}>
          {term ? (allChecked && matches.length ? "Clear matches" : "Select matches") :
            (allChecked ? "Clear" : "Select all")}
        </Button>
      </div>
      {searchable && <input type="search" aria-label="Find a state" placeholder="Find a state"
        value={search} onChange={event => setSearch(event.target.value)} />}
      <div className="foi-filter-options">
        {!matches.length && <span role="status">No matching states</span>}
        {matches.map(option => (
          <FormControlLabel key={option} label={option} className={selected.includes(option) ? "is-checked" : ""}
            control={<Checkbox size="small" checked={selected.includes(option)} onChange={() => toggle([option])}
              sx={{ "&.Mui-checked": { color: "#38598A" } }} />} />
        ))}
      </div>
    </section>
  );
}

function FilterPreview({ label, choices }) {
  if (!choices.length) return null;
  return (
    <span className="foi-filter-preview">
      <strong>{label} ({choices.length})</strong>
      <span role="list">
        {[...choices].sort((a, b) => a.localeCompare(b)).map(value =>
          <span key={value} role="listitem">{value}</span>
        )}
      </span>
    </span>
  );
}

// Reserve the clear action and the gaps between controls. Only reserve a
// disclosure when the complete set cannot fit. Keep the selection order stable.
function fittingChoices(row) {
  const width = node => node.getBoundingClientRect().width;
  const gap = parseFloat(getComputedStyle(row).columnGap) || 0;
  const available = width(row) - width(row.querySelector(".foi-filter-clear"));
  const chips = Array.from(row.querySelectorAll(".foi-filter-choice"));
  const samples = Array.from(row.querySelectorAll(".foi-filter-sample"), width);
  const widths = chips.map(chip => width(chip) + gap);
  let used = widths.reduce((total, size) => total + size, 0);
  for (let visible = widths.length; visible > 0; visible--) {
    const remaining = widths.length - visible;
    const more = remaining ? samples[String(remaining).length - 1] + gap : 0;
    if (used + more <= available) return visible;
    used -= widths[visible - 1];
  }
  return 0;
}

function AppliedChoices({ stateLabel, value, onRemove, onOpen, onClear, trigger }) {
  const row = useRef(null);
  const count = value.states.length + value.types.length + activeFlags(value).length;
  const [limit, setLimit] = useState(count);
  const visible = Math.min(limit, count);
  const remaining = count - visible;

  useLayoutEffect(() => {
    const node = row.current;
    const view = node.ownerDocument.defaultView;
    let lastLimit;
    const update = () => {
      const next = fittingChoices(node);
      if (next === lastLimit) return;
      lastLimit = next;
      // A focused chip or overflow button can disappear on a resize.
      const focus = node.ownerDocument.activeElement;
      if (node.contains(focus) && (Number(focus.dataset.choice) >= next ||
        (next === count && focus.hasAttribute("aria-haspopup")))) {
        trigger.current?.focus();
      }
      setLimit(next);
    };
    update();
    if (!view.ResizeObserver) {
      view.addEventListener("resize", update);
      return () => view.removeEventListener("resize", update);
    }
    // Showing or hiding chips changes layout. Wait until resize delivery has
    // finished, then measure the latest widths once for the entire frame.
    let frame = null;
    const observer = new view.ResizeObserver(() => {
      if (frame !== null) return;
      frame = view.requestAnimationFrame(() => {
        frame = null;
        update();
      });
    });
    observer.observe(node);
    node.querySelectorAll(".foi-filter-choice, .foi-filter-sample, .foi-filter-clear")
      .forEach(child => observer.observe(child));
    return () => {
      observer.disconnect();
      if (frame !== null) view.cancelAnimationFrame(frame);
    };
  }, [count, trigger, value]);

  const flags = activeFlags(value);
  const flagLabels = flags.map(key => queueFlags[key] + (value[key] ? ": Yes" : ": No"));
  const flagStart = value.states.length + value.types.length;
  const choices = (group, start, names = value[group]) => names.map((name, index) =>
    <button type="button" key={group + name} data-choice={start + index} className="foi-filter-chip foi-filter-choice"
      aria-label={"Remove " + name} aria-hidden={start + index >= visible || undefined}
      tabIndex={start + index >= visible ? -1 : 0} onClick={() => onRemove(group, group === "flags" ? flags[index] : name)}>
      {name}<span aria-hidden="true">×</span>
    </button>
  );
  const overflow = remaining > 0 && <>
    <FilterPreview label={stateLabel} choices={value.states.slice(visible)} />
    <FilterPreview label="Flags" choices={flagLabels.slice(Math.max(0, visible - flagStart))} />
    <FilterPreview label="Type" choices={value.types.slice(Math.max(0, visible - value.states.length))} />
  </>;
  return (
    <Box ref={row} className="foi-filter-summary" data-compact={visible === 0 || undefined}
      role="group" aria-label="Applied filters">
      {choices("states", 0)}
      {choices("types", value.states.length)}
      {choices("flags", flagStart, flagLabels)}
      {/* One width sample per digit length, using tabular numerals. */}
      {Array.from({ length: String(count).length }, (_, i) =>
        <span key={i} className="foi-filter-chip foi-filter-sample" aria-hidden="true"
          data-label={"+" + "8".repeat(i + 1) + " more"} />
      )}
      {remaining > 0 && <QueueHint title={overflow}>
        <button type="button" className="foi-filter-chip" aria-haspopup="dialog" onClick={onOpen}>
          {visible ? "+" + remaining + " more" : remaining + " selected"}
        </button>
      </QueueHint>}
      <Button className="foi-filter-clear" size="small" sx={blue} onClick={onClear}>Clear filters</Button>
    </Box>
  );
}

function QueueColumnFilters({ flagsEnabled, value, onApply, stateLabel, selection }) {
  const [anchor, setAnchor] = useState(null);
  const [draft, setDraft] = useState(empty);
  const trigger = useRef(null);
  const close = () => setAnchor(null);
  const open = () => {
    setDraft(value);
    setAnchor(trigger.current);
  };
  const remove = (group, choice) => {
    trigger.current?.focus();
    if (group === "flags") {
      const next = { ...value };
      delete next[choice];
      onApply(next);
      return;
    }
    onApply({ ...value, [group]: value[group].filter(option => option !== choice) });
  };
  const count = value.states.length + value.types.length + activeFlags(value).length;
  return <>
    <Button ref={trigger} variant="outlined" size="small" sx={blue} startIcon={<FilterList />}
      aria-haspopup="dialog" aria-expanded={Boolean(anchor)} onClick={open}>
      {count ? "Filters (" + count + ")" : "Filters"}
    </Button>
    {count > 0 && (
      <AppliedChoices trigger={trigger} stateLabel={stateLabel} value={value} onOpen={open} onRemove={remove}
        onClear={() => { trigger.current?.focus(); onApply(empty); }} />
    )}
    {selection.error && <Box role="alert" sx={{ display: "flex", alignItems: "center", gap: "6px" }}>
      Filters could not be saved.
      <Button size="small" sx={blue} onClick={() => { trigger.current?.focus(); selection.retry(); }}>Retry filters</Button>
    </Box>}
    <Popover open={Boolean(anchor)} anchorEl={anchor} onClose={close}
      anchorOrigin={{ vertical: "bottom", horizontal: "left" }}
      transformOrigin={{ vertical: "top", horizontal: "left" }}
      PaperProps={{ role: "dialog", "aria-label": "Filter requests", className: "foi-filter-panel" }}>
      <div className="foi-filter-groups">
        <SelectionGroup label={stateLabel} options={states} selected={draft.states} searchable
          onChange={next => setDraft({ ...draft, states: next })} />
        <SelectionGroup label="Type" options={types} selected={draft.types}
          onChange={next => setDraft({ ...draft, types: next })} />
      </div>
      {flagsEnabled && <div className="foi-queue-flags">
        {Object.entries(queueFlags).map(([key, label]) => (
          <label key={key}>{label}
            <select aria-label={label} value={String(draft[key] ?? "")}
              onChange={event => {
                const next = { ...draft };
                if (event.target.value === "") delete next[key];
                else next[key] = event.target.value === "true";
                setDraft(next);
              }}>
              <option value="">All</option>
              <option value="true">Yes</option>
              <option value="false">No</option>
            </select>
          </label>
        ))}
      </div>}
      <div className="foi-filter-actions">
        <Button sx={blue} onClick={() => setDraft(empty)}>Deselect all</Button>
        <Button sx={blue} onClick={close}>Cancel</Button>
        <Button variant="contained" disableElevation sx={{ ...control, bgcolor: "#38598A", "&:hover": { bgcolor: "#27466f" } }}
          onClick={() => { close(); onApply(draft); }}>Apply filters</Button>
      </div>
    </Popover>
  </>;
}

// Accept only options the user can see and clear. Keep the query reference
// stable across whole-document acknowledgements and unrelated settings edits.
const validChoices = (values, options) => Array.isArray(values)
  ? [...new Set(values.filter(value => options.includes(value)))] : [];

export function useQueueColumnFilters({ flagsEnabled = false, enabled, account, queueKey, requestFilter, onPageChange, preferences }) {
  const scope = JSON.stringify([account, queueKey, requestFilter]);
  const selection = useQueueViewSetting(scope, account, preferences?.savedColumnFilters, preferences?.saveColumnFilters);
  const key = JSON.stringify(enabled ? {
    states: validChoices(selection.value?.states, states),
    types: validChoices(selection.value?.types, types),
    ...(flagsEnabled ? pickFlags(selection.value) : {})
  } : empty);
  const columnFilters = useMemo(() => JSON.parse(key), [key]);
  const apply = value => {
    selection.change(value);
    onPageChange(0);
  };
  const filterControl = enabled ? <QueueColumnFilters flagsEnabled={flagsEnabled} key={scope + flagsEnabled} value={columnFilters} onApply={apply}
    selection={selection} stateLabel={queueKey === "ministry" ? "Request State" : "Current State"} /> : null;
  return { columnFilters, filterControl };
}
