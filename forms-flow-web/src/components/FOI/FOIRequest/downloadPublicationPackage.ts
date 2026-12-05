import { toast } from "react-toastify";
import {
  getFileFromS3,
  getFOIS3DocumentPreSignedUrl,
} from "../../../apiManager/services/FOI/foiOSSServices";

const saveBlob = (blob: Blob, filename: string) => {
  const fileURL = URL.createObjectURL(blob);
  const downloadLink = document.createElement("a");
  downloadLink.href = fileURL;
  downloadLink.download = filename;
  document.body.appendChild(downloadLink);
  downloadLink.click();
  URL.revokeObjectURL(fileURL);
};

// Downloads a stitched Open Information or Proactive Disclosure package as <requestNumber>.zip,
// reporting progress and the outcome in one toast. A failed download is reported, never thrown.
export const downloadPublicationPackage = (
  finalpackagepath: string,
  ministryId: any,
  requestNumber: string,
  bcgovcode: any,
  dispatch: any
) => {
  const toastID = toast.loading("Downloading file (0%)");
  const finish = (failed: boolean) => {
    toast.update(toastID, {
      render: failed ? "File download failed" : "Download complete",
      type: failed ? "error" : "success",
      className: "file-upload-toast",
      isLoading: false,
      autoClose: 3000,
      hideProgressBar: true,
      closeOnClick: true,
      pauseOnHover: true,
      draggable: true,
      closeButton: true,
    });
  };
  getFOIS3DocumentPreSignedUrl(
    finalpackagepath.split("/").slice(4).join("/"),
    ministryId,
    dispatch,
    (err: any, res: any) => {
      if (err) {
        finish(true);
        return;
      }
      getFileFromS3(
        { filepath: res },
        (_err: any, response: any) => {
          if (!_err) {
            saveBlob(
              new Blob([response.data], { type: "application/octet-stream" }),
              requestNumber + ".zip"
            );
          }
          finish(Boolean(_err));
        },
        (progressEvent: any) => {
          toast.update(toastID, {
            render:
              "Downloading file (" +
              Math.floor((progressEvent.loaded / progressEvent.total) * 100) +
              "%)",
            isLoading: true,
          });
        }
      );
    },
    "additionalfiles",
    bcgovcode
  );
};
