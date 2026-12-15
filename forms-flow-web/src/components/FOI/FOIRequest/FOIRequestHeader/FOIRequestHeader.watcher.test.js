import { render, screen } from "@testing-library/react";
import { Provider } from "react-redux";
import { MemoryRouter, Route } from "react-router-dom";
import configureStore from "redux-mock-store";
import thunk from "redux-thunk";
import FOIRequestHeader from ".";
import { httpGETRequest } from "../../../../apiManager/httpRequestHandler";

jest.mock("../../../../apiManager/httpRequestHandler", () => ({
  ...jest.requireActual("../../../../apiManager/httpRequestHandler"),
  httpGETRequest: jest.fn(),
}));

const renderHeader = (path, route, props = {}) => {
  const store = configureStore([thunk])({
    foiRequests: {
      foiAssignedToList: [],
      foiFullAssignedToList: [],
      foiWatcherList: [],
    },
    user: { userDetail: {} },
  });
  return render(
    <Provider store={store}>
      <MemoryRouter initialEntries={[path]}>
        <Route path={route}>
          <FOIRequestHeader
            headerValue=""
            requestDetails={{ currentState: "Open", dueDate: "2021-09-15" }}
            userDetail={{ preferred_username: "tester@idir", role: [] }}
            handleAssignedToInitialValue={jest.fn()}
            handleAssignedToValue={jest.fn()}
            handlestatusudpate={jest.fn()}
            createSaveRequestObject={jest.fn()}
            {...props}
          />
        </Route>
      </MemoryRouter>
    </Provider>
  );
};

const watcherCalls = () =>
  httpGETRequest.mock.calls
    .map(([url]) => url)
    .filter((url) => url.includes("/api/foiwatcher/"));

describe("FOIRequestHeader watchers", () => {
  beforeEach(() => {
    httpGETRequest.mockReset();
    httpGETRequest.mockResolvedValue({ data: [] });
  });

  it("loads watchers for an unopened request", async () => {
    renderHeader("/foi/reviewrequest/123", "/foi/reviewrequest/:requestId");

    expect(await screen.findByText("Watchers")).toBeInTheDocument();
    expect(watcherCalls()).toEqual([
      expect.stringMatching(/\/api\/foiwatcher\/rawrequest\/123$/),
    ]);
  });

  // A historical request is identified by its AXIS number, which the watcher
  // API rejects because it expects a numeric raw request id.
  it("does not show or load watchers for a historical request", () => {
    renderHeader(
      "/foi/historicalrequest/ABC-2000-00001",
      "/foi/historicalrequest/:requestId",
      { isHistoricalRequest: true, disableInput: true }
    );

    expect(watcherCalls()).toEqual([]);
    expect(screen.queryByText("Watchers")).not.toBeInTheDocument();
  });
});
