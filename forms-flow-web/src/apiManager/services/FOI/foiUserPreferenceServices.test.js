import {
  buildQueueColumnLayoutPreferenceDocument, getSavedRequestQueueColumnLayout, saveRequestQueueColumnLayout,
  getSavedRequestQueueSortModel, buildQueueSortPreferenceDocument, saveRequestQueueSortModel
} from "./foiUserPreferenceServices";
import {
  httpGETRequest,
  httpPUTRequest
} from "../../httpRequestHandler";

import API from "../../endpoints";

import {
  setQueueParams
} from "../../../actions/FOI/foiRequestActions";

import {
  USER_PREFERENCES_SET,
  USER_PREFERENCES_LOAD_FAILED
} from "../../../actions/FOI/userPreferenceActions";

import {
  normalizeUserPreferenceDocument,
  buildQueuePageSizePreferenceDocument,
  fetchUserPreferences,
  reloadUserPreferences,
  saveRequestQueuePageSize,
  saveRequestQueueColumnVisibility,
  getSavedRequestQueueColumnVisibility,
  buildQueueColumnVisibilityPreferenceDocument
} from "./foiUserPreferenceServices";


jest.mock("../../httpRequestHandler", () => ({
  httpGETRequest: jest.fn(),
  httpPUTRequest: jest.fn()
}));

jest.mock(
  "../../../actions/FOI/foiRequestActions",
  () => ({
    setQueueParams: jest.fn((payload) => ({
      type: "TEST_QUEUE_PARAMS",
      payload
    }))
  })
);


// CRA resets mock implementations before each test.
beforeEach(() => {
  setQueueParams.mockImplementation((payload) => ({
    type: "TEST_QUEUE_PARAMS",
    payload
  }));
});

const queueParams = {
  rowsState: {
    page: 3,
    pageSize: 100
  },
  sortModel: false,
  keyword: null
};


describe("foiUserPreferenceServices", () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });


  test("merges backend empty preferences with frontend defaults", () => {
    const document =
      normalizeUserPreferenceDocument({
        schemaVersion: 1,
        preferences: {}
      });

    expect(
      document.preferences.requestQueue.pageSize
    ).toBe(100);
  });


  test("preserves other preferences when changing queue page size", () => {
    const document =
      buildQueuePageSizePreferenceDocument(
        {
          schemaVersion: 1,
          preferences: {
            exampleSetting: true,
            requestQueue: {
              pageSize: 100
            }
          }
        },
        50
      );

    expect(document.preferences.exampleSetting).toBe(true);

    expect(
      document.preferences.requestQueue.pageSize
    ).toBe(50);
  });


  test("preserves requestQueue fields without adding dashboard hierarchy", () => {
    const document = normalizeUserPreferenceDocument({
      schemaVersion: 1,
      preferences: {
        appearance: { compactMode: true },
        requestQueue: { pageSize: 25, favoriteColumns: ["requestId"] }
      }
    });

    expect(document.preferences.requestQueue.pageSize).toBe(25);
    expect(document.preferences.requestQueue.favoriteColumns).toEqual(["requestId"]);
    expect(document.preferences.appearance.compactMode).toBe(true);
    expect(document.preferences).not.toHaveProperty("dashboard");
  });


  test("loads saved page size and applies it to queue params", async () => {
    httpGETRequest.mockResolvedValue({
      data: {
        schemaVersion: 1,
        preferences: {
          requestQueue: {
            pageSize: 50
          }
        }
      }
    });

    const dispatch = jest.fn();

    const getState = () => ({
      foiRequests: {
        queueParams
      }
    });

    await fetchUserPreferences()(dispatch, getState);

    expect(httpGETRequest).toHaveBeenCalledWith(
      API.FOI_USER_PREFERENCES,
      {}
    );

    expect(setQueueParams).toHaveBeenCalledWith({
      ...queueParams,
      rowsState: {
        ...queueParams.rowsState,
        page: 0,
        pageSize: 50
      }
    });

    expect(dispatch).toHaveBeenCalledWith(
      expect.objectContaining({
        type: USER_PREFERENCES_SET
      })
    );
  });


  test("preference load failure falls back without throwing", async () => {
    const warning = jest
      .spyOn(console, "warn")
      .mockImplementation(() => {});

    httpGETRequest.mockRejectedValue(
      new Error("preference API unavailable")
    );

    const dispatch = jest.fn();

    const result =
      await fetchUserPreferences()(
        dispatch,
        () => ({
          foiRequests: {
            queueParams
          }
        })
      );

    expect(
      result.preferences.requestQueue.pageSize
    ).toBe(100);

    expect(dispatch).toHaveBeenCalledWith({
      type: USER_PREFERENCES_LOAD_FAILED
    });

    warning.mockRestore();
  });


  test("sends only the queue page size and preserves the local preference document", async () => {
    const currentPreferences = {
      schemaVersion: 1,
      preferences: {
        exampleSetting: "preserved",
        requestQueue: {
          pageSize: 100
        }
      },
      isLoaded: true,
      loadError: false
    };

    httpPUTRequest.mockImplementation(
      (_url, document) =>
        Promise.resolve({
          data: document
        })
    );

    const dispatch = jest.fn();

    const saved =
      await saveRequestQueuePageSize(50)(
        dispatch,
        () => ({
          userPreferences: currentPreferences
        })
      );

    expect(httpPUTRequest).toHaveBeenCalledWith(
      `${API.FOI_USER_PREFERENCES}/queue`,
      { schemaVersion: 1, preferences: { requestQueue: { pageSize: 50 } } },
      undefined, true, 15000
    );

    const sentDocument =
      httpPUTRequest.mock.calls[0][1];

    expect(
      sentDocument.preferences.requestQueue.pageSize
    ).toBe(50);

    expect(
      saved.preferences.exampleSetting
    ).toBe("preserved");

    expect(
      saved.preferences.requestQueue.pageSize
    ).toBe(50);

    expect(dispatch).toHaveBeenCalledWith(
      expect.objectContaining({
        type: USER_PREFERENCES_SET
      })
    );
  });


  test("does not save before preferences finish loading", async () => {
    const warning = jest
      .spyOn(console, "warn")
      .mockImplementation(() => {});

    const result =
      await saveRequestQueuePageSize(50)(
        jest.fn(),
        () => ({
          userPreferences: {
            isLoaded: false,
            loadError: false
          }
        })
      );

    expect(result).toBeNull();
    expect(httpPUTRequest).not.toHaveBeenCalled();

    warning.mockRestore();
  });


  test("does not overwrite preferences after a load failure", async () => {
    const warning = jest
      .spyOn(console, "warn")
      .mockImplementation(() => {});

    const result =
      await saveRequestQueuePageSize(50)(
        jest.fn(),
        () => ({
          userPreferences: {
            isLoaded: true,
            loadError: true
          }
        })
      );

    expect(result).toBeNull();
    expect(httpPUTRequest).not.toHaveBeenCalled();

    warning.mockRestore();
  });

  test("serializes rapid changes and persists the most recent selection", async () => {
    let finishFirstRequest;

    const firstResponse = new Promise((resolve) => {
      finishFirstRequest = resolve;
    });

    httpPUTRequest
      .mockImplementationOnce(() => firstResponse)
      .mockImplementation((_url, document) => Promise.resolve({ data: document }));

    let state = {
      userPreferences: {
        schemaVersion: 1,
        preferences: {
          exampleSetting: "preserved",
          requestQueue: { pageSize: 100 }
        },
        isLoaded: true,
        loadError: false
      }
    };

    const dispatch = jest.fn((action) => {
      if (action.type === USER_PREFERENCES_SET) {
        state = {
          ...state,
          userPreferences: { ...state.userPreferences, ...action.payload }
        };
      }
    });

    const getState = () => state;

    const first = saveRequestQueuePageSize(20)(dispatch, getState);
    // The save queue chains a catch and a then before calling PUT.
    await Promise.resolve();
    await Promise.resolve();
    await Promise.resolve();

    expect(httpPUTRequest).toHaveBeenCalledTimes(1);

    const second = saveRequestQueuePageSize(50)(dispatch, getState);
    const third = saveRequestQueuePageSize(10)(dispatch, getState);

    expect(httpPUTRequest).toHaveBeenCalledTimes(1);

    finishFirstRequest({ data: httpPUTRequest.mock.calls[0][1] });
    await Promise.all([first, second, third]);

    const savedSizes = httpPUTRequest.mock.calls.map(
      ([, document]) => document.preferences.requestQueue.pageSize
    );

    expect(savedSizes).toEqual([20, 50, 10]);
    expect(state.userPreferences.preferences.requestQueue.pageSize).toBe(10);
    expect(state.userPreferences.preferences.exampleSetting).toBe("preserved");
  });


  test("continues the save queue after an earlier PUT fails", async () => {
    const warning = jest.spyOn(console, "warn").mockImplementation(() => {});

    try {
      httpPUTRequest
        .mockRejectedValueOnce(new Error("network failure"))
        .mockImplementation((_url, document) => Promise.resolve({ data: document }));

      const preferences = {
        schemaVersion: 1,
        preferences: { requestQueue: { pageSize: 100 } },
        isLoaded: true,
        loadError: false
      };

      const dispatch = jest.fn();
      const getState = () => ({ userPreferences: preferences });

      const first = saveRequestQueuePageSize(20)(dispatch, getState);
      const second = saveRequestQueuePageSize(50)(dispatch, getState);

      const [firstResult, secondResult] = await Promise.all([first, second]);

      expect(firstResult).toBeNull();
      expect(secondResult.preferences.requestQueue.pageSize).toBe(50);
      expect(httpPUTRequest).toHaveBeenCalledTimes(2);
    } finally {
      warning.mockRestore();
    }
  });

});


describe("server-backed request queue column preferences", () => {
  const initial = () => ({
    schemaVersion: 1,
    preferences: {
      appearance: { compactMode: true },
      requestQueue: {
        pageSize: 100,
        columnLayouts: { processing: { visibility: { receivedDate: true } } }
      }
    },
    isLoaded: true,
    loadError: false
  });

  const createStore = (preferences = initial(), username = "analyst1") => {
    let state = { userPreferences: preferences, user: { userDetail: { preferred_username: username } }, foiRequests: { queueParams } };
    const dispatch = jest.fn((action) => {
      if (action.type === USER_PREFERENCES_SET) {
        state = { ...state, userPreferences: { ...state.userPreferences, ...action.payload, isLoaded: true, loadError: false } };
      } else if (action.type === USER_PREFERENCES_LOAD_FAILED) {
        state = { ...state, userPreferences: { ...state.userPreferences, isLoaded: true, loadError: true } };
      } else if (action.type === "TEST_QUEUE_PARAMS") {
        state = { ...state, foiRequests: { ...state.foiRequests, queueParams: action.payload } };
      }
    });
    return {
      dispatch, getState: () => state,
      setUser: (name) => { state = { ...state, user: { userDetail: { preferred_username: name } } }; }
    };
  };

  beforeEach(() => {
    httpGETRequest.mockReset();
    httpPUTRequest.mockReset();
    httpPUTRequest.mockImplementation((_url, document) => Promise.resolve({ data: document }));
  });

  test("writes visibility without overwriting page size, other queues or unknown preferences", () => {
    const current = initial();
    const document = buildQueueColumnVisibilityPreferenceDocument(current, "intake", { currentState: false });
    expect(document.preferences.requestQueue.pageSize).toBe(100);
    expect(document.preferences.appearance).toEqual({ compactMode: true });
    expect(document.preferences.requestQueue.columnLayouts).toEqual({
      processing: { visibility: { receivedDate: true } },
      intake: { visibility: { currentState: false } }
    });
    expect(current.preferences.requestQueue.columnLayouts.intake).toBeUndefined();
  });

  test("reset removes only visibility, preserving future width and order settings", () => {
    const current = initial();
    current.preferences.requestQueue.columnLayouts.intake = {
      visibility: { currentState: false }, widths: { currentState: 160 }, order: ["currentState"]
    };
    const document = buildQueueColumnVisibilityPreferenceDocument(current, "intake", null);
    expect(document.preferences.requestQueue.columnLayouts.intake).toEqual({
      widths: { currentState: 160 }, order: ["currentState"]
    });
    expect(document.preferences.requestQueue.columnLayouts.processing).toEqual({ visibility: { receivedDate: true } });
    const empty = buildQueueColumnVisibilityPreferenceDocument(initial(), "processing", null);
    expect(empty.preferences.requestQueue).not.toHaveProperty("columnLayouts");
  });

  test("ignores invalid visibility values and rejects unsupported queues", () => {
    const document = buildQueueColumnVisibilityPreferenceDocument(initial(), "flex", { requestpagecount: true, flags: "false" });
    expect(getSavedRequestQueueColumnVisibility(document, "flex")).toEqual({ requestpagecount: true });
    expect(() => buildQueueColumnVisibilityPreferenceDocument(initial(), "unsupported-queue", {})).toThrow();
    expect(() => buildQueueColumnVisibilityPreferenceDocument(initial(), "__proto__", {})).toThrow();
  });

  test("reads the authenticated user's server-supplied layouts", async () => {
    const data = buildQueueColumnVisibilityPreferenceDocument(
      buildQueuePageSizePreferenceDocument(initial(), 20),
      "intake",
      { currentState: false }
    );
    httpGETRequest.mockResolvedValue({ data });
    const { dispatch, getState } = createStore();
    const loaded = await fetchUserPreferences()(dispatch, getState);
    expect(getSavedRequestQueueColumnVisibility(loaded, "intake")).toEqual({ currentState: false });
    expect(getSavedRequestQueueColumnVisibility(loaded, "processing")).toEqual({ receivedDate: true });
    expect(getSavedRequestQueueColumnVisibility(loaded, "flex")).toBeUndefined();

    expect(getState().userPreferences.preferences).toEqual(
      loaded.preferences
    );
    expect(dispatch).toHaveBeenCalledWith(
      expect.objectContaining({
        type: "TEST_QUEUE_PARAMS",
        payload: expect.objectContaining({
          rowsState: expect.objectContaining({
            page: 0,
            pageSize: 20
          })
        })
      })
    );
    expect(dispatch).not.toHaveBeenCalledWith({
      type: USER_PREFERENCES_LOAD_FAILED
    });
  });

  test("serializes interleaved page-size, visibility and reset writes in one queue", async () => {
    let finishFirst;
    httpPUTRequest.mockImplementationOnce(() => new Promise((resolve) => { finishFirst = resolve; }));
    const { dispatch, getState } = createStore();
    const first = saveRequestQueuePageSize(20)(dispatch, getState);
    await Promise.resolve(); await Promise.resolve(); await Promise.resolve();
    const second = saveRequestQueueColumnVisibility("intake", { currentState: false })(dispatch, getState);
    const third = saveRequestQueuePageSize(50)(dispatch, getState);
    const fourth = saveRequestQueueColumnVisibility("flex", { requestpagecount: true })(dispatch, getState);
    const fifth = saveRequestQueueColumnVisibility("processing", null)(dispatch, getState);
    expect(httpPUTRequest).toHaveBeenCalledTimes(1);
    finishFirst({ data: httpPUTRequest.mock.calls[0][1] });
    await Promise.all([first, second, third, fourth, fifth]);
    expect(httpPUTRequest).toHaveBeenCalledTimes(5);
    expect(getState().userPreferences.preferences.requestQueue).toEqual({
      pageSize: 50,
      columnLayouts: {
        intake: { visibility: { currentState: false } },
        flex: { visibility: { requestpagecount: true } }
      }
    });
    expect(getState().userPreferences.preferences.appearance).toEqual({ compactMode: true });
  });

  test("rejects invalid save input without clearing an existing layout", async () => {
    const warn = jest.spyOn(console, "warn").mockImplementation(() => {});
    try {
      const { dispatch, getState } = createStore();
      expect(await saveRequestQueueColumnVisibility("processing", undefined)(dispatch, getState)).toBeNull();
      expect(httpPUTRequest).not.toHaveBeenCalled();
      expect(getSavedRequestQueueColumnVisibility(getState().userPreferences, "processing")).toEqual({ receivedDate: true });
    } finally { warn.mockRestore(); }
  });

  test("does not persist layouts before load or after load failure", async () => {
    const warn = jest.spyOn(console, "warn").mockImplementation(() => {});
    try {
      for (const preferences of [{ ...initial(), isLoaded: false }, { ...initial(), loadError: true }]) {
        const { dispatch, getState } = createStore(preferences);
        expect(await saveRequestQueueColumnVisibility("intake", { currentState: false })(dispatch, getState)).toBeNull();
      }
      expect(httpPUTRequest).not.toHaveBeenCalled();
    } finally { warn.mockRestore(); }
  });

  test("continues to save after a failed visibility PUT", async () => {
    const warn = jest.spyOn(console, "warn").mockImplementation(() => {});
    try {
      httpPUTRequest.mockRejectedValueOnce(new Error("network failure"));
      const { dispatch, getState } = createStore();
      const failed = saveRequestQueueColumnVisibility("intake", { currentState: false })(dispatch, getState);
      const saved = saveRequestQueuePageSize(20)(dispatch, getState);
      expect(await failed).toBeNull();
      expect((await saved).preferences.requestQueue.pageSize).toBe(20);
      expect(getSavedRequestQueueColumnVisibility(getState().userPreferences, "intake")).toBeUndefined();
      expect(httpPUTRequest).toHaveBeenCalledTimes(2);
    } finally { warn.mockRestore(); }
  });

  test("drops queued edits and stale responses after the authenticated account changes", async () => {
    let finishFirst;
    httpPUTRequest.mockImplementationOnce(() => new Promise((resolve) => { finishFirst = resolve; }));
    const { dispatch, getState, setUser } = createStore();
    const first = saveRequestQueuePageSize(20)(dispatch, getState);
    await Promise.resolve(); await Promise.resolve(); await Promise.resolve();
    const second = saveRequestQueueColumnVisibility("intake", { currentState: false })(dispatch, getState);
    setUser("analyst2");
    finishFirst({ data: httpPUTRequest.mock.calls[0][1] });
    expect(await first).toBeNull();
    expect(await second).toBeNull();
    expect(dispatch).not.toHaveBeenCalled();
    expect(httpPUTRequest).toHaveBeenCalledTimes(1);
  });

  test("reload recovers failed hydration and deduplicates simultaneous requests", async () => {
    const { dispatch, getState } = createStore({ ...initial(), loadError: true });
    let finish;
    httpGETRequest.mockImplementation(() => new Promise((resolve) => { finish = resolve; }));
    const first = reloadUserPreferences()(dispatch, getState);
    const duplicate = reloadUserPreferences()(dispatch, getState);
    expect(duplicate).toBe(first);
    await Promise.resolve(); await Promise.resolve(); await Promise.resolve();
    const data = buildQueueColumnVisibilityPreferenceDocument(initial(), "intake", { currentState: false });
    finish({ data });
    expect(await first).toEqual(normalizeUserPreferenceDocument(data));
    expect(httpGETRequest).toHaveBeenCalledTimes(1);
    expect(getState().userPreferences.loadError).toBe(false);
    expect(getState().foiRequests.queueParams.rowsState.page).toBe(3);
    expect(getSavedRequestQueueColumnVisibility(getState().userPreferences, "intake")).toEqual({ currentState: false });
  });

  test("a failed reload is recoverable and never sends a PUT", async () => {
    const warn = jest.spyOn(console, "warn").mockImplementation(() => {});
    try {
      const { dispatch, getState } = createStore({ ...initial(), loadError: true });
      httpGETRequest.mockRejectedValueOnce(new Error("network unavailable"));
      expect(await reloadUserPreferences()(dispatch, getState)).toBeNull();
      expect(getState().userPreferences.loadError).toBe(true);
      httpGETRequest.mockResolvedValueOnce({ data: buildQueuePageSizePreferenceDocument(initial(), 20) });
      expect(await reloadUserPreferences()(dispatch, getState)).not.toBeNull();
      expect(getState().foiRequests.queueParams.rowsState).toEqual({ page: 0, pageSize: 20 });
      expect(getState().userPreferences.loadError).toBe(false);
      expect(httpPUTRequest).not.toHaveBeenCalled();
    } finally { warn.mockRestore(); }
  });

  test("reload waits for outstanding PUTs and ignores a response after account change", async () => {
    let finishSave, finishLoad;
    httpPUTRequest.mockImplementationOnce(() => new Promise((resolve) => { finishSave = resolve; }));
    httpGETRequest.mockImplementationOnce(() => new Promise((resolve) => { finishLoad = resolve; }));
    const { dispatch, getState, setUser } = createStore();
    const save = saveRequestQueuePageSize(20)(dispatch, getState);
    await Promise.resolve(); await Promise.resolve(); await Promise.resolve();
    const reload = reloadUserPreferences()(dispatch, getState);
    expect(httpGETRequest).not.toHaveBeenCalled();
    finishSave({ data: httpPUTRequest.mock.calls[0][1] });
    await save;
    await Promise.resolve(); await Promise.resolve();
    expect(httpGETRequest).toHaveBeenCalledTimes(1);
    dispatch.mockClear();
    setUser("analyst2");
    finishLoad({ data: initial() });
    expect(await reload).toBeNull();
    expect(dispatch).not.toHaveBeenCalled();
  });

});

describe("complete column layouts", () => {
  const initial = {
    schemaVersion: 1,
    preferences: { other: true, requestQueue: { pageSize: 20, columnLayouts: {
      intake: { visibility: { a: false }, future: "keep" }, flex: { widths: { b: 130 } }
    } } }, isLoaded: true, loadError: false
  };
  test("replaces known layout fields while preserving unknowns, other queues and page size", () => {
    const layout = { visibility: { b: true }, widths: { b: 240 }, order: ["b", "a"] };
    const saved = buildQueueColumnLayoutPreferenceDocument(initial, "intake", layout);
    expect(getSavedRequestQueueColumnLayout(saved, "intake")).toEqual({ ...layout, future: "keep" });
    expect(saved.preferences.requestQueue.columnLayouts.flex).toEqual({ widths: { b: 130 } });
    expect(saved.preferences.requestQueue.pageSize).toBe(20);
    expect(saved.preferences.other).toBe(true);
    const reset = buildQueueColumnLayoutPreferenceDocument(saved, "intake", null);
    expect(getSavedRequestQueueColumnLayout(reset, "intake")).toEqual({ future: "keep" });
    expect(initial.preferences.requestQueue.columnLayouts.intake.visibility).toEqual({ a: false });
  });
  test("rejects malformed layout structures without sending a PUT", async () => {
    const warn = jest.spyOn(console, "warn").mockImplementation(() => {});
    try {
      const getState = () => ({ userPreferences: initial });
      expect(await saveRequestQueueColumnLayout("intake", { order: "a" })(jest.fn(), getState)).toBeNull();
      expect(await saveRequestQueueColumnLayout("intake", undefined)(jest.fn(), getState)).toBeNull();
      expect(httpPUTRequest).not.toHaveBeenCalled();
      expect(() => buildQueueColumnLayoutPreferenceDocument(initial, "unsupported-queue", {})).toThrow();
    } finally { warn.mockRestore(); }
  });
  test("serializes layout and page-size saves and snapshots pending edits", async () => {
    let current = initial;
    const dispatch = jest.fn((action) => {
      if (action.type === USER_PREFERENCES_SET) current = { ...current, ...action.payload };
    });
    const getState = () => ({ userPreferences: current });
    httpPUTRequest.mockReset();
    httpPUTRequest.mockImplementation((_url, data) => Promise.resolve({ data }));
    const model = { visibility: { a: false }, widths: { b: 230 }, order: ["b", "a"] };
    const save = saveRequestQueueColumnLayout("intake", model)(dispatch, getState);
    model.widths.b = 999;
    model.order.reverse();
    const page = saveRequestQueuePageSize(50)(dispatch, getState);
    await Promise.all([save, page]);
    expect(httpPUTRequest).toHaveBeenCalledTimes(2);
    expect(current.preferences.requestQueue.pageSize).toBe(50);
    expect(getSavedRequestQueueColumnLayout(current, "intake")).toEqual({ visibility: { a: false }, widths: { b: 230 }, order: ["b", "a"], future: "keep" });
  });
});

describe("independent queue sort preferences", () => {
  const sort = [{ field: "applicantName", sort: "desc" }];
  const original = () => ({ schemaVersion: 1, isLoaded: true, loadError: false,
    preferences: { other: true, requestQueue: { pageSize: 20, columnLayouts: {
      intake: { visibility: { cfrduedate: false }, widths: { applicantName: 200 }, order: ["flags", "applicantName"] },
      flex: { sortModel: [{ field: "receivedDate", sort: "asc" }] }
    } } } });
  test("sort save and reset preserve layout, page size and other queues", () => {
    const current = original();
    const saved = buildQueueSortPreferenceDocument(current, "intake", sort);
    expect(getSavedRequestQueueSortModel(saved, "intake")).toEqual(sort);
    expect(getSavedRequestQueueColumnLayout(saved, "intake")).toEqual({ ...current.preferences.requestQueue.columnLayouts.intake, sortModel: sort });
    expect(buildQueueSortPreferenceDocument(saved, "intake", null)).toEqual(normalizeUserPreferenceDocument(current));
    expect(getSavedRequestQueueSortModel(current, "intake")).toBeUndefined();
  });
  test("layout reset preserves sorting and sort-only reset removes an empty layout", () => {
    const saved = buildQueueSortPreferenceDocument(original(), "intake", sort);
    const reset = buildQueueColumnLayoutPreferenceDocument(saved, "intake", null);
    expect(getSavedRequestQueueColumnLayout(reset, "intake")).toEqual({ sortModel: sort });
    expect(getSavedRequestQueueColumnLayout(buildQueueSortPreferenceDocument(reset, "intake", null), "intake")).toBeUndefined();
  });
  test.each([undefined, [], [{ field: "a", sort: "bad" }], [{ field: "", sort: "asc" }], [{ field: "a", sort: "asc" }, { field: "b", sort: "asc" }]])("rejects invalid sort %p", (model) => {
    expect(() => buildQueueSortPreferenceDocument(original(), "intake", model)).toThrow();
    expect(() => buildQueueSortPreferenceDocument(original(), "unsupported-queue", sort)).toThrow();
  });
  test("interleaves sort, layout, page size and reset with the same write queue", async () => {
    let state = { userPreferences: original(), user: { userDetail: { sub: "analyst" } } };
    const dispatch = jest.fn((action) => {
      if (action.type === USER_PREFERENCES_SET) state = { ...state, userPreferences: { ...state.userPreferences, ...action.payload } };
    });
    const getState = () => state;
    httpPUTRequest.mockReset();
    httpPUTRequest.mockImplementation((_url, data) => Promise.resolve({ data }));
    const model = [{ field: "applicantName", sort: "desc" }];
    const first = saveRequestQueueSortModel("intake", model)(dispatch, getState);
    model[0].sort = "asc";
    const second = saveRequestQueueColumnLayout("intake", { widths: { applicantName: 230 } })(dispatch, getState);
    const third = saveRequestQueuePageSize(50)(dispatch, getState);
    const fourth = saveRequestQueueSortModel("flex", null)(dispatch, getState);
    await Promise.all([first, second, third, fourth]);
    expect(httpPUTRequest).toHaveBeenCalledTimes(4);
    expect(state.userPreferences.preferences.requestQueue).toEqual({ pageSize: 50, columnLayouts: {
      intake: { widths: { applicantName: 230 }, sortModel: sort }
    } });
  });
});


describe("queue text wrapping preferences", () => {
  const { buildQueueWrapTextPreferenceDocument, getSavedRequestQueueWrapText,
    saveRequestQueueWrapText, buildQueueColumnLayoutPreferenceDocument, buildQueueSortPreferenceDocument } = require("./foiUserPreferenceServices");
  const initial = { schemaVersion: 1, preferences: { example: true, requestQueue: { pageSize: 20,
    columnLayouts: { intake: { widths: { currentState: 180 }, sortModel: [{ field: "currentState", sort: "asc" }] },
      flex: { visibility: { extensions: false } } } } } };
  test("wrap setting is independent of layout, sorting, page size and other queues", () => {
    const doc = buildQueueWrapTextPreferenceDocument(initial, "intake", true);
    expect(getSavedRequestQueueWrapText(doc, "intake")).toBe(true);
    expect(getSavedRequestQueueWrapText(doc, "flex")).toBe(false);
    expect(doc.preferences.requestQueue.pageSize).toBe(20);
    expect(doc.preferences.example).toBe(true);
    expect(doc.preferences.requestQueue.columnLayouts.flex).toEqual(initial.preferences.requestQueue.columnLayouts.flex);
    const reset = buildQueueSortPreferenceDocument(buildQueueColumnLayoutPreferenceDocument(doc, "intake", null), "intake", null);
    expect(getSavedRequestQueueWrapText(reset, "intake")).toBe(true);
    expect(buildQueueWrapTextPreferenceDocument(doc, "intake", false)).toEqual(initial);
    expect(() => buildQueueWrapTextPreferenceDocument(initial, "unsupported-queue", true)).toThrow();
    expect(() => buildQueueWrapTextPreferenceDocument(initial, "intake", "true")).toThrow();
  });
  test("serializes wrapping and page size through the same document writer", async () => {
    httpPUTRequest.mockReset();
    httpPUTRequest.mockImplementation((_url, data) => Promise.resolve({ data }));
    let state = { userPreferences: { ...initial, isLoaded: true, loadError: false }, user: { userDetail: { sub: "analyst" } } };
    const dispatch = jest.fn(action => {
      if (action.type === USER_PREFERENCES_SET) state = { ...state, userPreferences: { ...state.userPreferences, ...action.payload } };
    });
    const getState = () => state;
    await Promise.all([saveRequestQueueWrapText("intake", true)(dispatch, getState), saveRequestQueuePageSize(50)(dispatch, getState)]);
    expect(httpPUTRequest).toHaveBeenCalledTimes(2);
    expect(getSavedRequestQueueWrapText(state.userPreferences, "intake")).toBe(true);
    expect(state.userPreferences.preferences.requestQueue.pageSize).toBe(50);
  });
});


test("OI preference edits are independent of the three existing IAO layouts", () => {
  const { isRequestQueueColumnLayoutKey, buildQueueWrapTextPreferenceDocument } = require("./foiUserPreferenceServices");
  const current = { schemaVersion: 1, preferences: { requestQueue: { pageSize: 50, columnLayouts: {
    intake: { widths: { axisRequestId: 160 } },
    processing: { visibility: { receivedDate: true } },
    flex: { wrapText: true }
  } } } };
  const layout = { order: ["publicationStatus", "axisRequestId"], widths: { axisRequestId: 200 } };
  const sort = [{ field: "publicationStatus", sort: "asc" }];
  expect(isRequestQueueColumnLayoutKey("oi")).toBe(true);
  const saved = buildQueueWrapTextPreferenceDocument(
    buildQueueSortPreferenceDocument(
      buildQueueColumnVisibilityPreferenceDocument(
        buildQueueColumnLayoutPreferenceDocument(current, "oi", layout), "oi", { closedDate: false }
      ), "oi", sort
    ), "oi", true
  );
  expect(getSavedRequestQueueColumnLayout(saved, "oi")).toEqual({ ...layout, visibility: { closedDate: false }, sortModel: sort, wrapText: true });
  for (const key of ["intake", "processing", "flex"]) {
    expect(getSavedRequestQueueColumnLayout(saved, key)).toEqual(current.preferences.requestQueue.columnLayouts[key]);
  }
  expect(saved.preferences.requestQueue.pageSize).toBe(50);
  expect(getSavedRequestQueueColumnLayout(current, "oi")).toBeUndefined();
  const reset = buildQueueColumnLayoutPreferenceDocument(saved, "oi", null);
  expect(getSavedRequestQueueColumnLayout(reset, "oi")).toEqual({ sortModel: sort, wrapText: true });
});
