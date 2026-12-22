import React, { memo, useEffect, useRef, useState } from "react";
import { batch, useSelector, useStore } from "react-redux";
import InputBase from "@mui/material/InputBase";
import InputAdornment from "@mui/material/InputAdornment";
import SearchIcon from "@material-ui/icons/Search";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import QueueHint from "./QueueHint";
import ArrowForward from "@mui/icons-material/ArrowForward";
import { applyQueueSearchText, openRequestIdSearch } from "./queueSearchBridge";

const idSearchHelp = "Advanced Search uses the text in this box as a Request ID and clears previous Advanced Search filters. " +
  "Press Ctrl+Enter or Command+Enter to search by ID. Enter alone filters the queue.";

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
  const searchByRequestId = () => {
    cancelPending();
    batch(() => openRequestIdSearch(store, userDetail, draftRef.current, includeHistorical));
  };
  const handleKeyDown = event => {
    if (event.key !== "Enter" || event.isComposing || event.nativeEvent?.isComposing ||
        event.keyCode === 229 || event.nativeEvent?.keyCode === 229 || event.altKey || event.shiftKey) return;
    event.preventDefault();
    if (event.repeat) return;
    if (event.ctrlKey || event.metaKey) {
      if (draftRef.current.trim()) searchByRequestId();
    } else {
      cancelPending();
      applyQueueSearchText(store, userDetail, draftRef.current);
    }
  };

  return <>
    <label className="hideContent" htmlFor="filter">Search in Queue</label>
    <span id="queue-id-search-help" hidden>{idSearchHelp}</span>
    <Box sx={{ display: "flex", alignItems: "center", flexWrap: "wrap", gap: "4px 8px",
      width: "100%", minWidth: "min(90vw, 26rem)", boxSizing: "border-box", pl: "5px" }}>
      <InputBase id="filter" placeholder="Search in Queue ..." value={draft}
        onChange={handleChange} inputProps={{ onKeyDown: handleKeyDown, "aria-describedby": "queue-id-search-help" }}
        sx={{ color: "#38598A", minWidth: 0, flex: "1 1 155px" }}
        startAdornment={<InputAdornment position="start" sx={{ pl: "3px" }}><SearchIcon aria-hidden="true" /></InputAdornment>}
      />
      <QueueHint title={idSearchHelp}>
        <Box component="span" sx={{ display: "inline-flex", maxWidth: "calc(100% - 8px)", margin: "4px 8px 4px auto" }}>
          <Button type="button" size="small" variant="contained" disableElevation
            disabled={!draft.trim()} onClick={searchByRequestId} endIcon={<ArrowForward aria-hidden="true" />}
            aria-describedby="queue-id-search-help" aria-keyshortcuts="Control+Enter Meta+Enter"
            sx={{ textTransform: "none", fontWeight: 600, fontSize: "13px", lineHeight: 1.3,
              minHeight: "30px", px: "10px", color: "#fff", backgroundColor: "#38598A",
              border: "1px solid transparent", "&:hover": { backgroundColor: "#003366" },
              "&.Mui-disabled": { backgroundColor: "#f5f7fa", color: "#52657a", borderColor: "#8b9cb1" },
              "&.Mui-focusVisible": { outline: "2px solid #003366", outlineOffset: "2px" } }}>
            Advanced Search by Request ID
          </Button>
        </Box>
      </QueueHint>
    </Box>
  </>;
});
export default QueueSearchInput;
