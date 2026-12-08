import React from "react";
import { render } from "@testing-library/react";
import { Provider } from "react-redux";
import configureStore from "redux-mock-store";
import { PreviewModal } from "./PreviewModal";
import { EmailExport } from "../../../FOI/customComponents";
import { getFileFromS3, getOSSHeaderDetails } from "../../../../apiManager/services/FOI/foiOSSServices";

jest.mock("../../../FOI/customComponents", () => ({ EmailExport: jest.fn() }));
jest.mock("../../../../apiManager/services/FOI/foiOSSServices", () => ({
  getOSSHeaderDetails: jest.fn(),
  getFileFromS3: jest.fn(),
}));

it("keeps the correspondence body in the preview and export when the template download fails", () => {
  EmailExport.mockReturnValue(null);
  getOSSHeaderDetails.mockImplementation((files, dispatch, callback) => callback(null, [{}]));
  getFileFromS3.mockImplementation((header, callback) => callback(new Error("Download failed")));
  const store = configureStore([])({
    foiRequests: {
      foiRequestDetail: { firstName: "Alex", selectedMinistries: [{ name: "Ministry" }] },
      foiRequestExtesions: [],
      foiRequestCFRFormHistory: [],
    },
  });

  const { baseElement } = render(
    <Provider store={store}>
      <PreviewModal modalOpen attachments={[]} innerhtml="<p>Hello {{firstName}}</p>" />
    </Provider>
  );

  expect(getFileFromS3).toHaveBeenCalled();
  expect(baseElement.querySelector("iframe").getAttribute("srcdoc")).toBe("<p>Hello Alex</p>");
  expect(EmailExport.mock.calls[0][0].content).toBe("<p>Hello Alex</p>");
});
