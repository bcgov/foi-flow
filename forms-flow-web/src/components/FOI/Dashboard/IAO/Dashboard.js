import React, { useMemo } from "react";
import { useDispatch, useSelector } from "react-redux";
import { push } from "connected-react-router";
import FOI_COMPONENT_CONSTANTS from "../../../../constants/FOI/foiComponentConstants";
import Grid from "@mui/material/Grid";
import Queue from "./Queue";
import AdvancedSearch from "./AdvancedSearch";
import clsx from "clsx";
import { makeStyles } from "@material-ui/core/styles";
import Divider from "@mui/material/Divider";
import { ButtonBase } from "@mui/material";
import { getTableInfo } from "./columns";
import { getIAOEventQueueTableInfo } from "../EventQueueSearch/EventQueueColumns"
import { setShowAdvancedSearch, setResumeDefaultSorting, setShowEventQueue, setShowKeywordSearch } from "../../../../actions/FOI/foiRequestActions";
import KeywordSearch from "./KeywordSearch";
import EventQueueSearch from "../EventQueueSearch/index";

const useStyles = makeStyles(() => ({
  displayed: {
    display: "flex",
    marginTop: "2em",
  },
  hidden: {
    display: "none !important",
  },
  disabledTitle: {
    opacity: "0.3",
  },
}));

const Dashboard = ({ userDetail }) => {
  const user = useSelector((state) => state.user.userDetail);
  const tableInfo = useMemo(() => getTableInfo(user.groups), [user.groups]);
  const eventQueueTableInfo = getIAOEventQueueTableInfo();
  const classes = useStyles();
  const dispatch = useDispatch();

  const showAdvancedSearch = useSelector((state) => state.foiRequests.showAdvancedSearch);
  const showEventQueue = useSelector((state) => state.foiRequests.showEventQueue);
  const showKeywordSearch = useSelector((state) => state.foiRequests.showKeywordSearch);

  const isOITeam = user.groups.some(group => group.includes('OI Team'));

  const addRequest = (_e) => {
    dispatch(push(`/foi/addrequest`));
  };

  React.useEffect(() => {
    if (showAdvancedSearch) {
      document.title = 'FOI Advanced Search'
    } else if (showEventQueue) {
      document.title = 'Event Queue'
    } else if (showKeywordSearch) {
      document.title = 'Keyword Search'
    } else {
      document.title = 'FOI Request Queue'
    }
  }, [showAdvancedSearch, showEventQueue, showKeywordSearch]);

  return (
    <div className="container foi-container">
      <Grid
        container
        direction="row"
        className="foi-grid-container foi-iao-dashboard foi-dashboard-workspace"
        spacing={1}
      >
        <Grid
          item
          container
          direction="row"
          alignItems="center"
          xs={12}
          className="foi-dashboard-row2"
        >
          <Grid
            item
            xs
            container
            direction="row"
            justifyContent="flex-start"
            alignItems="center"
            sx={{
              flexWrap: {
                xs: "wrap",
                lg: "nowrap",
              },
            }}
          >
            <ButtonBase
              onClick={() => {
                dispatch(setShowKeywordSearch(false));
                dispatch(setShowAdvancedSearch(false));
                dispatch(setShowEventQueue(false));
                dispatch(setResumeDefaultSorting(true));
              }}
              disableRipple
            >
              <h3
                className={clsx("foi-request-queue-text", {
                  [classes.disabledTitle]: showAdvancedSearch || showEventQueue || showKeywordSearch,
                })}
              >
                Your FOI Request Queue
              </h3>
            </ButtonBase>
            <Divider
              sx={{
                mr: 2,
                ml: 2,
                borderRightWidth: 3,
                height: 28,
                borderColor: "black",
              }}
              flexItem
              orientation="vertical"
            />
            <ButtonBase
              onClick={() => {
                dispatch(setShowKeywordSearch(false));
                dispatch(setShowEventQueue(true));
                dispatch(setShowAdvancedSearch(false));
                dispatch(setResumeDefaultSorting(true));
              }}
              disableRipple
            >
              <h3
                className={clsx("foi-request-queue-text", {
                  [classes.disabledTitle]: !showEventQueue || showAdvancedSearch || showKeywordSearch,
                })}
              >
                Event Queue
              </h3>
            </ButtonBase>
            <Divider
              sx={{
                mr: 2,
                ml: 2,
                borderRightWidth: 3,
                height: 28,
                borderColor: "black",
              }}
              flexItem
              orientation="vertical"
            />
            <ButtonBase
              onClick={() => {
                dispatch(setShowKeywordSearch(false));
                dispatch(setShowAdvancedSearch(true));
                dispatch(setShowEventQueue(false));
                dispatch(setResumeDefaultSorting(true));
              }}
              disableRipple
            >
              <h3
                className={clsx("foi-request-queue-text", {
                  [classes.disabledTitle]: !showAdvancedSearch || showEventQueue || showKeywordSearch,
                })}
              >
                Advanced Search
              </h3>
            </ButtonBase>
            <Divider
              sx={{
                mr: 2,
                ml: 2,
                borderRightWidth: 3,
                height: 28,
                borderColor: "black",
              }}
              flexItem
              orientation="vertical"
            />
            <ButtonBase
              onClick={() => {
                dispatch(setShowKeywordSearch(true));
                dispatch(setShowAdvancedSearch(false));
                dispatch(setShowEventQueue(false));
                dispatch(setResumeDefaultSorting(true));
              }}
              disableRipple
            >
              <h3
                className={clsx("foi-request-queue-text", {
                  [classes.disabledTitle]: !showKeywordSearch || showEventQueue || showAdvancedSearch,
                })}
              >
                Keyword Search
              </h3>
            </ButtonBase>
          </Grid>
          <Grid
            item
            xs="auto"
            container
            justifyContent="flex-end"
          >
            {/* {!isOITeam && ( */}
            <button
              type="button"
              className="btn foi-btn-create foi-btn-add-request"
              onClick={addRequest}
            >
              {FOI_COMPONENT_CONSTANTS.ADD_REQUEST}
            </button>
            {/* )} */}
          </Grid>
        </Grid>
        {(!showAdvancedSearch && !showEventQueue && !showKeywordSearch) &&
          <Grid
            container
            direction="row"
            spacing={1}
            className="foi-iao-queue-workspace foi-queue-workspace"
            // className={clsx({
            //   [classes.hidden]: showAdvancedSearch || showEventQueue,
            // })}
            sx={{
              marginTop: "2em",
            }}
          >
            <Queue userDetail={userDetail} tableInfo={tableInfo} isOITeam={isOITeam} />
          </Grid>
        }
        {showEventQueue &&
          <Grid
            container
            direction="row"
            spacing={2}
            className="foi-queue-workspace"
            sx={{
              marginTop: "2em",
            }}
          // className={clsx({
          //   [classes.hidden]: !showEventQueue,
          // })}
          >
            <EventQueueSearch userDetail={userDetail} eventQueueTableInfo={eventQueueTableInfo}></EventQueueSearch>
          </Grid>
        }
        {showAdvancedSearch &&
          <Grid
            container
            direction="row"
            spacing={2}
            className="foi-queue-workspace"
            sx={{
              marginTop: "2em",
            }}
          // className={clsx({
          //   [classes.hidden]: !showAdvancedSearch,
          // })}
          >
            <AdvancedSearch userDetail={userDetail} />
          </Grid>
        }
        {showKeywordSearch &&
          <Grid
            container
            direction="row"
            spacing={2}
            className="foi-queue-workspace"
            sx={{
              marginTop: "2em",
            }}
          // className={clsx({
          //   [classes.hidden]: !showAdvancedSearch,
          // })}
          >
            <KeywordSearch userDetail={userDetail} />
          </Grid>
        }
      </Grid>
    </div>
  );
};

export default Dashboard;
