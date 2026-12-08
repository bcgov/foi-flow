import React from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { Provider } from "react-redux";
import configureStore from "redux-mock-store";
import { toast } from "react-toastify";
import { saveAs } from "file-saver";
import { downloadZip } from "client-zip";
import { getFileFromS3, getOSSHeaderDetails } from "../../../../apiManager/services/FOI/foiOSSServices";
import CommentStructure from "./CommentStructure";

jest.mock("react-toastify", () => ({ toast: { warn: jest.fn() } }));
jest.mock("file-saver", () => ({ saveAs: jest.fn() }));
jest.mock("client-zip", () => ({ downloadZip: jest.fn() }));
jest.mock("html-to-pdf-js", () => Object.assign(
  () => ({ from: () => ({ outputPdf: async () => new Blob(["email body"]) }) }),
  { __esModule: true }
));
jest.mock("./ActionContext", () => ({ ActionContext: require("react").createContext({}) }));
jest.mock("./NewCommentIndicator", () => () => null);
jest.mock("../../../../apiManager/services/FOI/foiOSSServices", () => ({
  getFileFromS3: jest.fn(),
  getOSSHeaderDetails: jest.fn(),
}));

it.each([0, 1, 2])("saves the email ZIP and reports any omissions when %i of 2 attachments download", async (successCount) => {
  const attachments = ["first.pdf", "second.pdf"].map(filename => ({
    filename, documenturipath: "/bucket/" + filename,
  }));
  getOSSHeaderDetails.mockResolvedValue({ data: attachments });
  getFileFromS3.mockImplementation(async (header, done) => {
    if (attachments.indexOf(header) < successCount) {
      done(null, { data: "attachment", headers: {} });
    } else {
      done(new Error("Download failed"));
    }
  });
  const archive = new Blob(["zip"]);
  downloadZip.mockReturnValue({ blob: async () => archive });
  render(
    <Provider store={configureStore([])({})}>
      <CommentStructure isEmail fullName="Sender" currentIndex={0}
        i={{ text: "Email body", date: "2026-12-07", attachments }} />
    </Provider>
  );
  fireEvent.click(screen.getByRole("button", { name: "actions" }));
  fireEvent.click(screen.getByRole("menuitem", { name: "Download" }));

  await waitFor(() => expect(saveAs).toHaveBeenCalledWith(archive, "Sender 2026-12-07.zip"));
  const names = downloadZip.mock.calls[0][0].map(entry => entry.name);
  expect(names).toEqual([...attachments.slice(0, successCount).map(file => file.filename), "Email Body.pdf"]);
  if (successCount === attachments.length) {
    expect(toast.warn).not.toHaveBeenCalled();
  } else {
    expect(toast.warn).toHaveBeenCalledTimes(1);
    expect(toast.warn).toHaveBeenCalledWith(`The ZIP is incomplete. Missing attachments (${2 - successCount} of 2).`);
  }
});
