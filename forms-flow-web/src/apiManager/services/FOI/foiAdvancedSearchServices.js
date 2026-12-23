import { httpGETRequest } from "../../httpRequestHandler";
import API from "../../endpoints";
import { catchError } from "./foiServicesUtil";
import UserService from "../../../services/UserService";
import { captureSession } from "../../../services/sessionOwnership";

export const fetchAdvancedSearchData = ({
  page = 1,
  size = 10,
  sort = [{ field: "currentState", sort: "desc" }],
  userID = null,
  search = "",
  keywords = [],
  requestState = [],
  requestStatus = [],
  requestType = [],
  requestFlags = [],
  dateRangeType = null,
  fromDate = null,
  toDate = null,
  publicBodies = [],
  callback,
  errorCallback,
  dispatch,
}) => {
  const current = captureSession();
  if (!current()) return;
  let sortingItems = [];
  let sortingOrders = [];
  sort.forEach((item) => {
    sortingItems.push(item.field);
    sortingOrders.push(item.sort);
  });

  httpGETRequest(
    API.FOI_GET_ADVANCED_SEARCH,
    {
      page: page,
      size: size,
      sortingitems: sortingItems,
      sortingorders: sortingOrders,
      userid: userID,
      search: (keywords.length === 1 && keywords[0] === "") ? null : search,
      keywords: keywords,
      requestState: requestState,
      requestStatus: requestStatus,
      requestType: requestType,
      requestFlags: requestFlags,
      dateRangeType: dateRangeType,
      fromDate: fromDate,
      toDate: toDate,
      publicBodies: publicBodies,
    },
    UserService.getToken()
  )
    .then((res) => {
      if (!current()) return;
      if (res.data) {
        callback(res.data);
      } else {
        throw new Error();
      }
    })
    .catch((error) => {
      if (!current(error)) return;
      catchError(error, dispatch);
      errorCallback("Error in fetching dashboard advanced search data for IAO");
    });
};
