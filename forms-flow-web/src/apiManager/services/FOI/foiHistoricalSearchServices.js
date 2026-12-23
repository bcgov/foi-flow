import { httpGETRequest } from "../../httpRequestHandler";
import API from "../../endpoints";
import { catchError } from "./foiServicesUtil";
import UserService from "../../../services/UserService";
import { captureSession } from "../../../services/sessionOwnership";

export const fetchHistoricalSearchData = ({
  page = 1,
  size = 10,
  sort = [{ field: "receivedDate", sort: "desc" }],  
  search = "",
  keywords = [],  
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
  // let sortingItems = [];
  // let sortingOrders = [];
  // sort.forEach((item) => {
  //   sortingItems.push(item.field);
  //   sortingOrders.push(item.sort);
  // });

  httpGETRequest(
    API.FOI_HISTORICAL_SEARCH_API,
    {
      page: page,
      size: size,
      sortingitem: sort[0]['field'],
      sortingorder: sort[0]['sort'],
      search: (keywords.length === 1 && keywords[0] === "") ? null : search,
      keywords: keywords,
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
      errorCallback("Error in fetching historicalsearch for IAO");
    });
};
