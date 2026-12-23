import { queueColumnParams } from "../../../constants/FOI/queueFlags";
import {
  httpPOSTRequest,
  httpGETRequest,
  httpPUTRequest
} from "../../httpRequestHandler";
import API from "../../endpoints";
import {
  setFOIRequestList,
  setQueuePage,
  serviceActionError,
  setFOILoader,
  setFOIRequestDetail,
  setFOIMinistryViewRequestDetail,
  clearRequestDetails,
  clearMinistryViewRequestDetails,
  setFOIRequestDescriptionHistory,
  setFOIMinistryRequestList,
  setOpenedMinistries,
  setRestrictedReqTaglist,  
  setRequestExtensions,
} from "../../../actions/FOI/foiRequestActions";
import { fetchFOIAssignedToList, fetchFOIMinistryAssignedToList, fetchFOIProcessingTeamList } from "./foiMasterDataServices";
import { catchError, fnDone} from './foiServicesUtil';
import UserService from "../../../services/UserService";
import { captureSession } from "../../../services/sessionOwnership";
import { replaceUrl } from "../../../helper/FOI/helper";
import { persistRequestFieldsNotInAxis } from "../../../components/FOI/FOIRequest/utils";
import { StateEnum } from "../../../constants/FOI/statusEnum";

export const fetchFOIRequestList = () => {
  return (dispatch) => {
    httpGETRequest(API.FOI_GET_REQUESTS_API, {}, UserService.getToken())
      .then((res) => {
        if (res.data) {
          const foiRequests = res.data;
          let data = foiRequests.map((foiRequest) => {
            return { ...foiRequest };
          });
          dispatch(clearRequestDetails({}));
          dispatch(setFOIRequestList(data));
          dispatch(setFOILoader(false));
        } else {
          dispatch(serviceActionError(res));
          throw new Error("Error in fetching dashboard data for IAO");
        }
      })
      .catch((error) => {
        catchError(error, dispatch);
      });
  };
};

const queueId = value => Number.isSafeInteger(value) && value > 0;
const queueText = value => typeof value === "string" && value.trim().length > 0;

const validQueueRow = (row, ministry, oi) => {
  if (!queueId(row?.id) || !queueText(row.currentState) ||
      !queueText(row.requestType) || !queueText(row.idNumber)) return false;
  const proactive = row.requestType === (oi ? "PD" : "proactive disclosure");
  const rawNumber = row.idNumber === "U-00" + row.id;
  const raw = !ministry && !oi && row.ministryrequestid === undefined && rawNumber;
  const blankAxis = row.axisRequestId === "" || row.axisRequestId === null;
  if (!queueText(row.axisRequestId) && !(blankAxis && (raw || proactive))) return false;

  // Missing Ministry IDs select the raw review route. Only raw results can
  // omit this ID. Open Information explicitly returns null for raw filings.
  if (queueId(row.ministryrequestid) || raw) return true;
  return oi && proactive && row.ministryrequestid === null && (rawNumber || row.idNumber === row.axisRequestId);
};

// A failed or incomplete response must never look like an empty page.
const validQueuePage = (result, page, size, ministry, oi) => {
  const { data, meta } = result || {};
  return Array.isArray(data) && meta?.page === page &&
    Number.isSafeInteger(meta.total) && meta.total >= 0 && meta.pages === Math.ceil(meta.total / size) &&
    data.length === Math.max(0, Math.min(size, meta.total - (page - 1) * size)) &&
    data.every(row => validQueueRow(row, ministry, oi));
};

// One dashboard is mounted per store. Its page owns any subsequent assignment lookup.
const latestPage = new WeakMap();

const fetchQueuePage = ministry => (
  page = 1,
  size = 10,
  sort = [{ field: "defaultSorting", sort: "asc" }],
  filters = null,
  keyword = null,
  additionalFilter = "All",
  userID = null,
  columnFilters = null,
  scope
) => (dispatch, getState) => {
  const { user } = getState();
  const username = user?.userDetail?.preferred_username;
  if (!user?.isAuthenticated || !user.isAuthorized || !username || (userID && userID !== username)) return;

  const ownsSession = captureSession(getState);
  if (!ownsSession()) return;
  const request = {};
  latestPage.set(dispatch, request);
  const current = error => latestPage.get(dispatch) === request && ownsSession(error);

  dispatch(setQueuePage({ status: "pending", scope, ministry }));
  const url = ministry ? API.FOI_GET_MINISTRY_REQUESTS_PAGE_API : API.FOI_GET_REQUESTS_PAGE_API;
  httpGETRequest(url, {
    page, size,
    sortingitems: sort.map(item => item.field),
    sortingorders: sort.map(item => item.sort),
    filters,
    ...queueColumnParams(columnFilters),
    keyword, additionalfilter: additionalFilter, userid: userID
  }, UserService.getToken())
    .then(({ data, status }) => {
      if (!current()) return;
      const oi = !ministry && (scope?.queueKey === "oi" || user.userDetail.groups?.includes("/OI Team"));
      if (status !== 200 || !validQueuePage(data, page, size, ministry, oi)) throw new Error("Invalid queue page");
      dispatch(ministry ? clearMinistryViewRequestDetails({}) : clearRequestDetails({}));
      if (!current()) return;
      dispatch(setQueuePage({ status: "loaded", scope, data, ministry }));
      const code = ministry && data.data?.[0]?.bcgovcode;
      if (code && current()) dispatch(fetchFOIMinistryAssignedToList(code, undefined, current));
    })
    .catch(error => {
      if (!current(error)) return;
      dispatch(serviceActionError(error));
      if (current()) dispatch(setQueuePage({ status: "failed", scope, ministry }));
    });

  return () => {
    if (!current()) return;
    latestPage.delete(dispatch);
    dispatch(setQueuePage({ status: "retired", ministry }));
  };
};

export const fetchFOIRequestListByPage = fetchQueuePage(false);
export const fetchFOIMinistryRequestListByPage = fetchQueuePage(true);

export const fetchFOIMinistryRequestList = () => {
  return (dispatch) => {
    httpGETRequest(API.FOI_GET_MINISTRY_REQUESTS_API, {}, UserService.getToken())
      .then((res) => {
        if (res.data) {
          const foiRequests = res.data;
          let data = foiRequests.map((foiRequest) => {
            foiRequest.bcgovcode = foiRequest.idNumber.split("-")[0];
            return { ...foiRequest };
          });
          dispatch(clearMinistryViewRequestDetails({}));
          if (foiRequests > 0)
            dispatch(fetchFOIMinistryAssignedToList( foiRequests[0].bcgovcode.toLowerCase()));     
          dispatch(setFOIMinistryRequestList(data));
          dispatch(setFOILoader(false));
        } else {
          dispatch(serviceActionError(res));
          throw new Error("Error in fetching dashboard data for Ministry");
        }
      })
      .catch((error) => {        
        catchError(error, dispatch);
      });
  };
};

export const fetchFOIRequestDetailsWrapper = (requestId, ministryId, userGroups) => {
  if (ministryId) {
    return fetchFOIRequestDetails(requestId, ministryId, userGroups);
  } else {
    return fetchFOIRawRequestDetails(requestId, userGroups);
  }
};

export const fetchFOIRawRequestDetails = (requestId, userGroups) => {
  const apiUrlgetRequestDetails = replaceUrl(
    API.FOI_RAW_REQUEST_API,
    "<requestid>",
    requestId
  );
  return (dispatch) => {
    httpGETRequest(apiUrlgetRequestDetails, {}, UserService.getToken())
      .then((res) => {
        if (res.data) {
          const foiRequest = res.data;
          dispatch(clearRequestDetails({}));
          dispatch(setFOIRequestDetail(foiRequest));
          const ministryCode = (foiRequest.currentState !== StateEnum.redirect.name && foiRequest.requestType === 'personal') ? foiRequest.selectedMinistries[0].code.toLowerCase() : "";
          let isagbcpsteam = false;
          if (!ministryCode && foiRequest.selectedMinistries[0].code.toLowerCase() == 'ag' && userGroups && userGroups.includes('BCPS Team')) isagbcpsteam = true;
          dispatch(fetchFOIAssignedToList(foiRequest.requestType.toLowerCase(), foiRequest.currentState.replace(/\s/g, '').toLowerCase(), ministryCode, isagbcpsteam));
          dispatch(fetchFOIProcessingTeamList(foiRequest.requestType.toLowerCase() == 'proactive disclosure'? 'general' : foiRequest.requestType.toLowerCase()));
          dispatch(setFOILoader(false));
        } else {
          dispatch(serviceActionError(res));
          throw new Error(`Error in fetching raw request details for request# ${requestId}`);
        }
      })
      .catch((error) => {
        catchError(error, dispatch);
      });
  }
};

export const fetchFOIRequestDetails = (requestId, ministryId, userGroups) => {
  
  const apiUrlgetRequestDetails = replaceUrl(replaceUrl(
    API.FOI_REQUEST_API,
    "<requestid>",
    requestId
  ), "<ministryid>", ministryId);
  return (dispatch) => {
    httpGETRequest(apiUrlgetRequestDetails, {}, UserService.getToken())
      .then((res) => {
        if (res.data) {
          const foiRequest = res.data;
          dispatch(clearRequestDetails({}));
          dispatch(setFOIRequestDetail(foiRequest));
          const ministryCode = foiRequest.selectedMinistries[0].code.toLowerCase();
          let isagbcpsteam = false;
          if (ministryCode === 'ag' && userGroups && userGroups.includes('BCPS Team')) {
            isagbcpsteam = true;
          }
          dispatch(fetchFOIAssignedToList(foiRequest.requestType.toLowerCase(), foiRequest.currentState.replace(/\s/g, '').toLowerCase(), ministryCode, isagbcpsteam));
          dispatch(fetchFOIMinistryAssignedToList(ministryCode));
          dispatch(fetchFOIProcessingTeamList(foiRequest.requestType.toLowerCase()));
          dispatch(setFOILoader(false));
        } else {
          dispatch(serviceActionError(res));
          dispatch(setFOILoader(false));
          throw new Error(`Error in fetching request details for request# ${requestId} ministry# ${ministryId}`)
        }
      })
      .catch((error) => {
        catchError(error, dispatch);
      });
  };
};

export const fetchFOIMinistryViewRequestDetails = (requestId, ministryId) => {
  const apiUrlgetRequestDetails = replaceUrl(replaceUrl(
    API.FOI_MINISTRYVIEW_REQUEST_API,
    "<requestid>",
    requestId
  ), "<ministryid>", ministryId);
  return (dispatch) => {
    httpGETRequest(apiUrlgetRequestDetails, {}, UserService.getToken())
      .then((res) => {
        if (res.data) {
          const foiRequest = res.data;
          dispatch(clearMinistryViewRequestDetails({}));
          dispatch(setFOIMinistryViewRequestDetail(foiRequest));
          dispatch(fetchFOIMinistryAssignedToList(foiRequest.selectedMinistries[0].code.toLowerCase()));
          dispatch(setFOILoader(false));
        } else {
          dispatch(serviceActionError(res));
          dispatch(setFOILoader(false));
          throw new Error(`Error in fetching ministry request details for request# ${requestId} ministry# ${ministryId}`)
        }
      })
      .catch((error) => {
        catchError(error, dispatch);
      });
  };
};

export const saveRequestDetails = (data, urlIndexCreateRequest, requestId, ministryId, ...rest) => {
  const done = fnDone(rest);
  let id = urlIndexCreateRequest > -1 ? -1 : requestId;
  let apiUrl = "";
  if (ministryId) {
    apiUrl = replaceUrl(replaceUrl(
      API.FOI_REQUEST_API,
      "<requestid>",
      requestId
    ), "<ministryid>", ministryId);
  }
  else {
    apiUrl = replaceUrl(
      API.FOI_RAW_REQUEST_API,
      "<requestid>",
      id
    );
  }
  return (dispatch) => {
    httpPOSTRequest(apiUrl, data)
      .then((res) => {
        if (res.data) {
          done(null, res.data);
        } else {
          dispatch(serviceActionError(res));
          throw new Error(`Error in saving request details for the request# ${requestId} and ministry# ${ministryId}`);
        }
      })
      .catch((error) => {
        done(error);
        catchError(error, dispatch);
      });
  };
};

export const openRequestDetails = (data, ...rest) => {
  const done = fnDone(rest);
  return (dispatch) => {
    httpPOSTRequest(API.FOI_POST_REQUEST_POST, data)
      .then((res) => {
        if (res.data) {
          done(null, res.data);
        } else {
          dispatch(serviceActionError(res));
          throw new Error("Error while opening the request");
        }
      })
      .catch((error) => {
        done(error);
        catchError(error, dispatch);
      });
  };
};

export const saveMinistryRequestDetails = (data, requestId, ministryId, ...rest) => {
  const done = fnDone(rest);
  let apiUrl = "";
  if (ministryId) {
    apiUrl = replaceUrl(replaceUrl(
      API.FOI_MINISTRYVIEW_REQUEST_API,
      "<requestid>",
      requestId
    ), "<ministryid>", ministryId);
    return (dispatch) => {
      httpPOSTRequest(apiUrl, data)
        .then((res) => {
          if (res.data) {
            done(null, res.data);
          } else {
            dispatch(serviceActionError(res));
            throw new Error(`Error while saving the ministry request (request# ${requestId}, ministry# ${ministryId})`);            
          }
        })
        .catch((error) => {
          done(error);
          catchError(error, dispatch);
        });
    };
  }
};

export const fetchFOIRequestDescriptionList = (requestId, ministryId) => {
  let apiUrl = "";
  if (ministryId) {
    apiUrl = replaceUrl(replaceUrl(
      API.FOI_MINISTRY_REQUEST_DESCRIPTION,
    ), "<ministryid>", ministryId);
  }
  else {
    apiUrl = replaceUrl(
      API.FOI_RAW_REQUEST_DESCRIPTION,
      "<requestid>",
      requestId
    );
  }
  return (dispatch) => {
    httpGETRequest(apiUrl, {}, UserService.getToken())
      .then((res) => {
        if (res.data) {
          dispatch(setFOIRequestDescriptionHistory(res.data.audit));
          dispatch(setFOILoader(false));
        } else {
          dispatch(serviceActionError(res));
          dispatch(setFOILoader(false));
          throw new Error(`Error while fetching the request description history (request# ${requestId}, ministry# ${ministryId})`);
        }
      })
      .catch((error) => {
        catchError(error, dispatch);
      });
  };
};

export const fetchOpenedMinistriesForNotification = (notification, ...rest) => {
  const done = fnDone(rest);
  const apiUrlgetRequestDetails = replaceUrl(
    API.FOI_GET_OPENED_MINISTRIES,
    "<requestid>",
    notification.requestid,
    "<names>",
    "ministries"
  );
  return (dispatch) => {
    httpGETRequest(apiUrlgetRequestDetails, {}, UserService.getToken())
      .then((res) => {
        if (res.data) {
          dispatch(setOpenedMinistries(res.data));
          done(null, res.data);
        } else {
          dispatch(serviceActionError(res));
          throw new Error(`Error in fetching raw request details for request# ${notification.requestId}`);
        }
      })
      .catch((error) => {
        catchError(error, dispatch);
      });
  }
};

export const checkDuplicateAndFetchRequestDataFromAxis = (axisRequestId, isModal,requestDetails, ...rest) => {
  const done = fnDone(rest);
  const apiUrlCheckAxisIdExists = replaceUrl(
    API.FOI_CHECK_AXIS_REQUEST_ID,
    "<axisrequestid>",
    axisRequestId
  );
  return (dispatch) => {
    httpGETRequest(apiUrlCheckAxisIdExists, {}, UserService.getToken())
      .then((res) => {
        if (res.data) {
          if(!res.data.ispresent){
            dispatch(fetchRequestDataFromAxis(axisRequestId, isModal,requestDetails,(err, data) => {
              if(!err)
                done(null, data);
              else {
                  done(null,"Exception happened while fetching request from AXIS.");
                  dispatch(serviceActionError(res));
                  throw new Error(`Error in fetching request from AXIS.`);
              }
            }));
          }
          else
            done(null,"Axis Id exists");
        } else {
          dispatch(serviceActionError(res));
          throw new Error(`Error in fetching axis request ids.`);
        }
      })
      .catch((error) => {
        catchError(error, dispatch);
      });
  }
};

export const fetchRequestDataFromAxis = (axisRequestId, isModal,requestDetails, ...rest) => {
  const done = fnDone(rest);
  const apiUrlgetRequestDetails = replaceUrl(
    API.FOI_GET_AXIS_REQUEST_DATA,
    "<axisrequestid>",
    axisRequestId
  );
  return (dispatch) => {
    httpGETRequest(apiUrlgetRequestDetails, {}, UserService.getToken())
      .then((res) => {
        if (res.data) {
          let newRequest = res.data;
          if(!isModal && Object.entries(newRequest).length !== 0){
            if(Object.entries(requestDetails).length !== 0 && requestDetails.currentState === "Unopened"){
              newRequest= persistRequestFieldsNotInAxis(newRequest,requestDetails);
            }
            dispatch(setFOIRequestDetail(newRequest));
          }
          done(null, newRequest);
        } else {
          done(null,"Exception happened while GET operations of request");
          dispatch(serviceActionError(res));
          throw new Error(`Error in fetching request from AXIS.`);
        }
      })
      .catch((error) => {
        catchError(error, dispatch);
        if (error.message.indexOf('401')> -1)
        {
          done(null,"Unauthorized-RestrictedAxisRequest");
        }
        else{
        
        done(null,"Exception happened while GET operations of request");
        }
      });
  }
};

export const restrictRequest = (data, requestId, ministryId, type="iao", ...rest) => {
  const done = fnDone(rest);
  let apiUrl = "";
  if (ministryId){
    apiUrl= replaceUrl(replaceUrl(
      API.FOI_POST_MINISTRYREQUEST_RESTRICTION,
      "<ministryrequestid>",
      ministryId),"<type>",type
    ); 
  }
  else{
    apiUrl= replaceUrl(
      API.FOI_POST_RAWREQUEST_RESTRICTION,
      "<requestid>",
      requestId
    );
  }
  return (dispatch) => {
    httpPOSTRequest(apiUrl, data)
      .then((res) => {
        if (res.data) {
          done(null, res.data);
        } else {
          dispatch(serviceActionError(res));
          throw new Error("Error while restricting/unrestricting the request");
        }
      })
      .catch((error) => {
        done(error);
        catchError(error, dispatch);
      });
  };
};

export const fetchRestrictedRequestCommentTagList = (requestid, ministryId, ...rest) => {
  const done = fnDone(rest);
  const apiUrlgetRequestDetails = ministryId? replaceUrl(
    API.FOI_GET_RESTRICTED_MINISTRYREQUEST_TAG_LIST,
    "<ministryrequestid>",
    ministryId
  ) : replaceUrl(
    API.FOI_GET_RESTRICTED_RAWREQUEST_TAG_LIST,
    "<requestid>",
    requestid
  );
  return (dispatch) => {
    httpGETRequest(apiUrlgetRequestDetails, {}, UserService.getToken())
      .then((res) => {
        if (res.data) {
          dispatch(setRestrictedReqTaglist(res.data));
          done(null, res.data);
        } else {
          dispatch(serviceActionError(res));
          throw new Error(`Error in fetching user list for tagging in comments# ${requestid}`);
        }
      })
      .catch((error) => {
        catchError(error, dispatch);
      });
  }
};

export const deleteOIPCDetails = (requestId, ministryId, ...rest) => {
  const done = fnDone(rest);
  let apiUrl= replaceUrl(replaceUrl(
    API.FOI_REQUEST_SECTION_API,
    "<ministryid>",
    ministryId),"<requestid>",requestId
  );
  const data = {isoipcreview: false, oipcdetails: []}
  return (dispatch) => {
    httpPOSTRequest(`${apiUrl}/oipc`, data)
      .then((res) => {
        if (res.data) {
          done(null, res.data);
        } else {
          dispatch(serviceActionError(res));
          throw new Error(`Error while saving the OIPC Details for the (request# ${requestId}, ministry# ${ministryId})`);            
        }
      })
      .catch((error) => {
        done(error);
        catchError(error, dispatch);
      });
  };
}

export const fetchHistoricalRequestDetails = (requestId) => {
  
  const apiUrlgetRequestDetails = API.FOI_HISTORICAL_REQUEST_API + "/" + requestId;
  return (dispatch) => {
    httpGETRequest(apiUrlgetRequestDetails, {}, UserService.getToken())
      .then((res) => {
        if (res.data) {
          const foiRequest = res.data;
          dispatch(clearRequestDetails({}));
          dispatch(setFOIRequestDetail(foiRequest));
          dispatch(setFOILoader(false));
        } else {
          dispatch(serviceActionError(res));
          dispatch(setFOILoader(false));
          throw new Error(`Error in fetching request details for request# ${requestId}`)
        }
      })
      .catch((error) => {
        catchError(error, dispatch);
      });
  };
};

export const fetchFOIHistoricalRequestDescriptionList = (requestId) => {
  let apiUrl = API.FOI_HISTORICAL_REQUEST_DESCRIPTION_API + "/" + requestId;

  return (dispatch) => {
    httpGETRequest(apiUrl, {}, UserService.getToken())
      .then((res) => {
        if (res.data) {
          dispatch(setFOIRequestDescriptionHistory(res.data));
          dispatch(setFOILoader(false));
        } else {
          dispatch(serviceActionError(res));
          dispatch(setFOILoader(false));
          throw new Error(`Error while fetching the request description history (request# ${requestId})`);
        }
      })
      .catch((error) => {
        catchError(error, dispatch);
      });
  };
};

export const fetchHistoricalExtensions = (
  requestId,
) => {
  const apiUrl = API.FOI_HISTORICAL_REQUEST_EXTENSIONS_API + "/" + requestId

  return (dispatch) => {
    httpGETRequest(apiUrl, {}, UserService.getToken())
    .then((res) => {
      if (res.data) {
        dispatch(setRequestExtensions(res.data));
        dispatch(setFOILoader(false));
      } else {
        console.log("Error in fetching attachment list", res);
        dispatch(serviceActionError(res));
      }
    })
    .catch((error) => {
      console.log("Error in fetching attachment list", error);
      dispatch(serviceActionError(error));
    });
  }
};

export const updateSpecificRequestSection = (data, field, requestId, ministryId, ...rest) => {
  const done = fnDone(rest);
  let apiUrl= replaceUrl(replaceUrl(
    API.FOI_REQUEST_SECTION_API,
    "<ministryid>",
    ministryId),"<requestid>",requestId
  );
  return (dispatch) => {
    httpPOSTRequest(`${apiUrl}/${field}`, data)
      .then((res) => {
        if (res.data) {
          done(null, res.data);
        } else {
          dispatch(serviceActionError(res));
          throw new Error(`Error while updating ${field} for the (request# ${requestId}, ministry# ${ministryId})`);            
        }
      })
      .catch((error) => {
        dispatch(serviceActionError(error));
        done(error);
      });
  };
}

export const linkedRequestsLists = (queryParams,axisrequestid, ministrycode, ...rest) => {
  const done = fnDone(rest);
  const serializedQueryParams = new URLSearchParams(queryParams).toString();
  const fixedQueryParams = serializedQueryParams.replace(/\+/g, '%20');
  let url= replaceUrl(replaceUrl(
      API.FOI_GET_LINKED_REQUESTS_LIST+`?${fixedQueryParams}`,
      "<ministrycode>",
      ministrycode),"<axisrequestid>",
      axisrequestid
    );
  return (dispatch) => {
    httpGETRequest(url, {}, UserService.getToken())
      .then((res) => {
        if (res.data) {
          done(null, res.data);
        } else {
          dispatch(serviceActionError(res));
          throw new Error(`Error in fetching axis request ids.`);
        }
      })
      .catch((error) => {
        catchError(error, dispatch);
      });
  }
};

export const deleteLinkedRequest = (data, axisid, ...rest) => {
  const done = fnDone(rest);
  const apiUrl= replaceUrl(API.FOI_REQUEST_REMOVE_LINKEDREQUESTS, "<axisrequestid>", axisid);
  return (dispatch) => {
    httpPUTRequest(apiUrl, data, UserService.getToken())
      .then((res) => {
        if (res.status === 201) {
          done(null, res.data);
        } else {
          console.error("API failed to update and remove linkedrequest:", res);
          dispatch(serviceActionError(res));       
        }
      })
      .catch((error) => {
        done(error);
        catchError(error, dispatch);
      });
  };
}

export const saveLinkedRequests = (data, axisid, ...rest) => {
  const done = fnDone(rest);
  const apiUrl= replaceUrl(API.FOI_REQUEST_ADD_LINKEDREQUESTS, "<axisrequestid>", axisid);
  return (dispatch) => {
    httpPOSTRequest(apiUrl, data, UserService.getToken())
      .then((res) => {
        if (res.status === 201) {
          done(null, res.data);
        } else {
          console.error("API failed to update and remove linkedrequest:", res);
          dispatch(serviceActionError(res)); 
        }
      })
      .catch((err) => {
        done(err);
        catchError(err, dispatch);
      });
  }
}
