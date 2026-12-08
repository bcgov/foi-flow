import { toast } from "react-toastify";
import {
  getFileFromS3,
  getFOIS3DocumentPreSignedUrl,
} from "../../../apiManager/services/FOI/foiOSSServices";
import { downloadPublicationPackage } from "./downloadPublicationPackage";

jest.mock("react-toastify", () => ({
  toast: { loading: jest.fn(() => "toast-id"), update: jest.fn() },
}));
jest.mock("../../../apiManager/services/FOI/foiOSSServices", () => ({
  getFileFromS3: jest.fn(),
  getFOIS3DocumentPreSignedUrl: jest.fn(),
}));

const presign = getFOIS3DocumentPreSignedUrl as jest.Mock;
const download = getFileFromS3 as jest.Mock;
const lastToast = () => (toast.update as jest.Mock).mock.calls.at(-1);
const PATH = "https://s3.example/bucket/EDU-2026-1/package/final.zip";

describe("downloadPublicationPackage", () => {
  let click: jest.SpyInstance;

  beforeEach(() => {
    jest.clearAllMocks();
    URL.createObjectURL = jest.fn(() => "blob:url");
    URL.revokeObjectURL = jest.fn();
    click = jest.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
    presign.mockImplementation((path, ministryId, dispatch, done) => done(null, "https://signed"));
  });

  afterEach(() => {
    click.mockRestore();
  });

  test("requests the package path below the bucket and saves <requestNumber>.zip", () => {
    download.mockImplementation((header, done) => done(null, { data: "zip" }));

    downloadPublicationPackage(PATH, 7, "EDU-2026-1", "EDU", "dispatch");

    expect(presign).toHaveBeenCalledWith(
      "EDU-2026-1/package/final.zip", 7, "dispatch", expect.any(Function), "additionalfiles", "EDU"
    );
    expect(download).toHaveBeenCalledWith({ filepath: "https://signed" }, expect.any(Function), expect.any(Function));
    expect(click).toHaveBeenCalledTimes(1);
    expect(document.querySelector('a[download="EDU-2026-1.zip"]')).not.toBeNull();
    expect(lastToast()).toEqual(["toast-id", expect.objectContaining({ render: "Download complete", type: "success" })]);
  });

  test("reports a failed S3 download without saving", () => {
    download.mockImplementation((header, done) => done("Error in getting files from S3"));

    downloadPublicationPackage(PATH, 7, "EDU-2026-1", "EDU", "dispatch");

    expect(click).not.toHaveBeenCalled();
    expect(lastToast()).toEqual(["toast-id", expect.objectContaining({ render: "File download failed", type: "error" })]);
  });

  test("reports a failed presigned URL request without downloading", () => {
    presign.mockImplementation((path, ministryId, dispatch, done) => done("Error"));

    downloadPublicationPackage(PATH, 7, "EDU-2026-1", "EDU", "dispatch");

    expect(download).not.toHaveBeenCalled();
    expect(lastToast()).toEqual(["toast-id", expect.objectContaining({ render: "File download failed", type: "error" })]);
  });

  test("shows download progress", () => {
    download.mockImplementation((header, done, onProgress) => onProgress({ loaded: 1, total: 4 }));

    downloadPublicationPackage(PATH, 7, "EDU-2026-1", "EDU", "dispatch");

    expect(lastToast()).toEqual(["toast-id", { render: "Downloading file (25%)", isLoading: true }]);
  });
});
