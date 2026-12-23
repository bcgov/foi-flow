import {
    httpGETRequest,
    httpDELETERequest,
  } from "../../httpRequestHandler";
  import API from "../../endpoints";
  import {
    serviceActionError,
  } from "../../../actions/FOI/foiRequestActions";
  import{
    setFOINotifications,
  } from "../../../actions/FOI/foiNotificationActions"
  import { captureSession } from "../../../services/sessionOwnership";
  import UserService from "../../../services/UserService";
  import { replaceUrl } from "../../../helper/FOI/helper"; 
  import {fnDone} from './foiServicesUtil';

  
  export const fetchFOINotifications = (done = () => {}, active = () => true) => {
    return (dispatch, getState) => {
      const ownsSession = captureSession(getState);
      const current = error => active() && ownsSession(error);
      if (!current()) return;
      httpGETRequest(API.FOI_GET_NOTIFICATIONS, {}, UserService.getToken())
        .then((res) => {
          if (!current()) return;
          if (res.data) {
            dispatch(setFOINotifications(res.data));
            done(null, res.data);
          } else {
            dispatch(serviceActionError(res));
          }
        })
        .catch((error) => {
          if (!current(error)) return;
          dispatch(serviceActionError(error));
          done(error);
        });
    };
  };

  export const deleteFOINotifications = (idNumber, notificationId, type, ...rest) => {
    const done = fnDone(rest);
    let apiUrl = "";
    if(type){
      apiUrl = replaceUrl(replaceUrl(
        API.FOI_DELETE_ALL_NOTIFICATIONS,
        "<type>",
        type
      ));
    }
    else{
      apiUrl = replaceUrl(replaceUrl(
        API.FOI_DELETE_NOTIFICATION,
        "<idNumber>",
        idNumber
      ), "<notificationId>", notificationId);
    }
    return (dispatch, getState) => {
      const current = captureSession(getState);
      if (!current()) return;
      httpDELETERequest(apiUrl, UserService.getToken())
        .then((res) => {
          if (!current()) return;
          dispatch(fetchFOINotifications());
          if (res.data) {
            done(null, res.data);
          } else {
            dispatch(serviceActionError(res));
            done("Error dismissing Notification");
          }
        })
        .catch((error) => {
          if (!current(error)) return;
          dispatch(serviceActionError(error));
          done(error);
        });
    };
  };
