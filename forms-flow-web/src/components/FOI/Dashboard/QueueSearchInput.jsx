import React, { memo, useEffect, useRef, useState } from "react";
import { batch, useSelector, useStore } from "react-redux";
import InputBase from "@mui/material/InputBase";
import InputAdornment from "@mui/material/InputAdornment";
import SearchIcon from "@material-ui/icons/Search";
import Button from "@mui/material/Button";
import { applyQueueSearchText, openRequestIdSearch } from "./queueSearchBridge";

// Keep the live draft local to the search control, not the virtualized grid.
// The user can hand off the very latest character before debounce expires.
const QueueSearchInput = memo(({ userDetail, includeHistorical = false }) => {
  const store = useStore();
  const keyword = useSelector(state => state.foiRequests.queueParams?.keyword) || "";
  const [draft, setDraft] = useState(keyword);
  const draftRef = useRef(keyword);
  const timer = useRef(null);
  const cancelPending = () => {
    if (timer.current !== null) clearTimeout(timer.current);
    timer.current = null;
  };
  useEffect(() => () => {
    if (timer.current !== null) clearTimeout(timer.current);
  }, []);
  useEffect(() => {
    // A pending local keystroke is newer than the last committed value.
    if (timer.current === null && draftRef.current.trim() !== keyword) {
      draftRef.current = keyword;
      setDraft(keyword);
    }
  }, [keyword]);

  const handleChange = event => {
    const text = event.target.value;
    draftRef.current = text;
    setDraft(text);
    cancelPending();
    timer.current = setTimeout(() => {
      timer.current = null;
      applyQueueSearchText(store, userDetail, text);
    }, 500);
  };
  const searchAll = () => {
    cancelPending();
    batch(() => openRequestIdSearch(store, userDetail, draftRef.current, includeHistorical));
  };
  const handleKeyDown = event => {
    if (event.key !== "Enter" || event.isComposing || event.nativeEvent?.isComposing ||
        event.keyCode === 229 || event.nativeEvent?.keyCode === 229 || event.altKey || event.shiftKey) return;
    event.preventDefault();
    if (event.repeat) return;
    if (event.ctrlKey || event.metaKey) {
      if (draftRef.current.trim()) searchAll();
    } else {
      cancelPending();
      applyQueueSearchText(store, userDetail, draftRef.current);
    }
  };

  return <>
    <label className="hideContent" htmlFor="filter">Search in Queue</label>
    <InputBase id="filter" placeholder="Search in Queue ..." value={draft}
      onChange={handleChange} inputProps={{ onKeyDown: handleKeyDown }} fullWidth
      sx={{ color: "#38598A", minWidth: 0 }}
      startAdornment={<InputAdornment position="start" sx={{ pl: 1 }}><SearchIcon aria-hidden="true" /></InputAdornment>}
      endAdornment={<InputAdornment position="end" sx={{ pr: 0.5 }}>
        <Button type="button" size="small" disabled={!draft.trim()}
          onClick={searchAll} title="Search by ID in Advanced Search (Ctrl+Enter)"
          sx={{ color: "#38598A", textTransform: "none", whiteSpace: "nowrap", fontWeight: "bold" }}>
          Search all by ID
        </Button>
      </InputAdornment>}
    />
  </>;
});
export default QueueSearchInput;
