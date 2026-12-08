import React, {useState} from 'react';
import { useDispatch, useSelector } from "react-redux";
import Grid from "@material-ui/core/Grid";
import Dialog from '@material-ui/core/Dialog';
import DialogActions from '@material-ui/core/DialogActions';
import DialogContent from '@material-ui/core/DialogContent';
import DialogContentText from '@material-ui/core/DialogContentText';
import DialogTitle from '@material-ui/core/DialogTitle';
import IconButton from '@material-ui/core/IconButton';
import CloseIcon from '@material-ui/icons/Close';
import type { previewParams } from './types';
import { getOSSHeaderDetails, getFileFromS3 } from "../../../../apiManager/services/FOI/foiOSSServices";
import { renderTemplate, applyVariables, getTemplateVariables, getTemplateVariablesAsync, renderTemplateNoParams } from './util';
import { OSS_S3_BUCKET_FULL_PATH, FOI_FFA_URL } from "../../../../constants/constants";
import { EmailExport } from '../../../FOI/customComponents';
import logo from "../../../../assets/FOI/images/logo-banner.png";
import { TextField } from '@mui/material';


export const PreviewModal = React.memo(({
  modalOpen,
  handleClose,
  handleSave,
  handleSendPreviewEmail,
  isSendPreviewEmail = false,
  handleExportAsPdfButton,
  innerhtml,
  handleExport,
  attachments,
  templateInfo,
  enableSend,
  selectedEmails,
  selectedCCEmails,
  correspondenceSubject
}: previewParams) => {

  const dispatch = useDispatch();

  //gets the request detail from the store
  const requestDetails: any = useSelector((state: any) => state.foiRequests.foiRequestDetail);
  const requestExtensions: any = useSelector((state: any) => state.foiRequests.foiRequestExtesions);
  const responsePackagePdfStitchStatus = useSelector((state: any) => state.foiRequests.foiPDFStitchStatusForResponsePackage);
  const cfrFeeData = useSelector((state: any) => state.foiRequests.foiRequestCFRFormHistory);
  const [previewEmailAddress, setPreviewEmailAddress] = useState("")
  
  //get template
  const rootpath = OSS_S3_BUCKET_FULL_PATH
  const templatePath = "/TEMPLATES/EMAILS/header_footer_template.html";
  const [template, setTemplate] = useState("{{content}}");
  const fileInfoList = [{
    filename: "header_footer_template.html",
    s3sourceuri: rootpath+templatePath
  }]
  const replaceFFAUrlLogo = (template: string, logo: string) => {
    return template.replace(/{{ffaurl}}\/logobanner\.jpg/g, logo);
  };
  React.useEffect(() => {
    getOSSHeaderDetails(fileInfoList, dispatch, (err: any, res: any) => {
      if (!err) {
        res.map(async (header: any, _index: any) => {
          getFileFromS3(header, async (_err: any, response: any) => {
            if (_err) {
              // Render the preview without the header/footer template.
              console.log("Could not load the email header/footer template", _err);
              return;
            }
            let html = await new Response(response.data).text();
            html = replaceFFAUrlLogo(html, logo);
            setTemplate( `${html}` );
          });
        });
      }
    });
  }, []);
  
  requestDetails["ffaurl"] = FOI_FFA_URL;

  const templateVariables = getTemplateVariables(requestDetails, requestExtensions, responsePackagePdfStitchStatus, cfrFeeData, templateInfo);
  const handleSend = () => {
    const callback = (templateVariables: any) => {
      handleSave( applyVariables(innerhtml, templateVariables ) );
    };
    getTemplateVariablesAsync(requestDetails, requestExtensions, responsePackagePdfStitchStatus, cfrFeeData, templateInfo, callback);
    // handleSave(innerhtml);
  };
  const handleSendPreviewEmailButton = (emailAddress: string) => {
    const callback = (templateVariables: any) => {
      handleSendPreviewEmail( applyVariables(innerhtml, templateVariables ) , emailAddress);
    };
    getTemplateVariablesAsync(requestDetails, requestExtensions, responsePackagePdfStitchStatus, cfrFeeData, templateInfo, callback);
  };
  const emailTemplate = renderTemplate(template, innerhtml, templateVariables);
  // const emailTemplate = renderTemplateNoParams(template, innerhtml);

  if (isSendPreviewEmail) {
    return (
      <div className="state-change-dialog">        
      <Dialog
        open={modalOpen}
        onClose={handleClose}
        aria-labelledby="state-change-dialog-title"
        aria-describedby="state-change-dialog-description"
        maxWidth={'md'}
        fullWidth={true}
      >
        <DialogTitle disableTypography id="state-change-dialog-title">
            <h2 className="state-change-header">Send Preview Email</h2>
            <IconButton aria-label= "close" onClick={handleClose}>
              <CloseIcon />
            </IconButton>
        </DialogTitle>
        <DialogContent>
          <DialogContentText id="state-change-dialog-description" component={'span'}>
            <div className="state-change-email-note">
              <p>
                Please enter an email address you would like to send an email preview to. This will 
                allow you to preview the email before sending it to the applicant and/or other intended 
                recipients. Note that the preview email <span style={{ fontWeight: '900' }}>will not</span> include attachments.
              </p>
            </div>
              <Grid container direction="row" justifyContent="center" alignItems="center" xs={12}>
                <Grid item xs={8}>
                <TextField 
                  value={previewEmailAddress}
                  onChange={(e) => setPreviewEmailAddress(e.target.value)}
                  variant="outlined"
                  id="previewEmailAddress"
                  label="Email Address"
                  inputProps={{ "aria-labelledby": "previewEmailAddress-label" }}
                  InputLabelProps={{ shrink: true }}
                  fullWidth
                ></TextField>
                </Grid>
              </Grid>
          </DialogContentText>
        </DialogContent>
        <DialogActions>
          <button 
          className="btn-bottom btn-save" 
          onClick={() => handleSendPreviewEmailButton(previewEmailAddress)}
          >
            Send Preview Email
          </button>
          <button className="btn-cancel" onClick={handleClose}>
            Cancel
          </button>
        </DialogActions>
      </Dialog>
    </div>

    )
  }
  return (
    <div className="state-change-dialog">        
    <Dialog
      open={modalOpen}
      onClose={handleClose}
      aria-labelledby="state-change-dialog-title"
      aria-describedby="state-change-dialog-description"
      maxWidth={'md'}
      fullWidth={true}
    >
      <DialogTitle disableTypography id="state-change-dialog-title">
          <h2 className="state-change-header">Preview Email</h2>
          <IconButton aria-label= "close" onClick={handleClose}>
            <CloseIcon />
          </IconButton>
      </DialogTitle>
      <DialogContent>
        <DialogContentText id="state-change-dialog-description" component={'span'}>
          <div className="state-change-email-note">
            <>
            <p><span style={{fontWeight: 'bold'}}>Email from: </span>{requestDetails.assignedGroupEmail}</p>
            <p><span style={{fontWeight: 'bold'}}>Email to: </span>{selectedEmails?.join(', ')}</p>
            <p><span style={{fontWeight: 'bold'}}>CC to: </span>{selectedCCEmails?.join(', ')}</p>
            <p><span style={{fontWeight: 'bold'}}>Email subject: </span>{correspondenceSubject}</p>
            </>
          </div>
          <div className="preview-container">
            <iframe srcDoc={ emailTemplate } className="preview-frame" sandbox="allow-same-origin" />
          </div>
          <div className="preview-container">
            {attachments.map((file: any, index: number) => (
              <div key={file.filename}>
                <u>{file.filename}</u>
              </div>
            ))}
          </div>
        </DialogContentText>
      </DialogContent>
      <DialogActions>
      { !enableSend && 
        <EmailExport 
          handleExport={handleExport}
          content={emailTemplate}
          handleExportAsPdfButton={handleExportAsPdfButton}
        />
      }
      { enableSend && 
        <button 
        className="btn-bottom btn-save" 
        disabled={!enableSend}
        onClick={handleSend}
        >
          Send Email
        </button>
      }
        <button className="btn-cancel" onClick={handleClose}>
          Cancel
        </button>
      </DialogActions>
    </Dialog>
  </div>

  )
})
