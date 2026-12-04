import React from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { useSelector } from "react-redux";
import { ConfirmationModal } from "../..";

jest.mock('keycloak-js', () => ({
  __esModule: true,
  default: jest.fn(),
}));
jest.mock("react-redux", () => ({ useDispatch: jest.fn(), useSelector: jest.fn() }));
useSelector.mockImplementation((selector) =>
  selector({
    user: {
        userDetail: {
            groups: ["ABC"],
            preferred_username: '',
        }
    }
  })
);

const mockRequest = {
    "additionalPersonalInfo": {
        "alsoKnownAs": null,
        "birthDate": ""
    },
    "assignedToFirstName": "Markus",
    "assignedToLastName": "Naslund",
    "assignedministrygroup": "ECC Ministry Team",
    "assignedministrypersonFirstName": "ECC",
    "assignedministrypersonLastName": "FOI",
    "axisApplicantID": null,
    "axisRequestId": "ECC-2026-000003",
    "axisSyncDate": null,
    "axislanpagecount": 0,
    "axispagecount": 0,
    "bcgovcode": "ECC",
    "businessName": null,
    "category": "Interest Group",
    "categoryid": 3,
    "cfrDueDate": "2026-12-14",
    "closedate": null,
    "currentState": "Open",
    "deliveryMode": "",
    "deliverymodeid": null,
    "description": "test",
    "divisions": [],
    "dueDate": "2027-01-13",
    "earliestEligiblePublicationDate": "",
    "email": "test@gmail.com",
    "estimatedpagecount": null,
    "estimatedtaggedpagecount": null,
    "firstName": "Connor",
    "foiRequestApplicantID": 2,
    "fromDate": "",
    "id": 3,
    "idNumber": "ECC-2026-000003",
    "identityVerified": null,
    "isactive": true,
    "isconsultflag": false,
    "isofflinepayment": false,
    "isoipcreview": false,
    "isphasedrelease": false,
    "isreopened": false,
    "lastName": "Mcdavid",
    "lastStatusUpdateDate": [
        "2026-11-30"
    ],
    "linkedRequests": [],
    "linkedRequestsInfo": [],
    "middleName": null,
    "oipcdetails": [],
    "oipublicationstatus_id": null,
    "oistatusid": null,
    "onholdTransitionDate": null,
    "originalDueDate": "2027-01-13",
    "proactiveDisclosureCategory": "",
    "proactivedisclosurecategoryid": null,
    "processingmessage": "",
    "processingstatus": "",
    "programareaid": 38,
    "publicationDate": "",
    "receivedDate": "2026 Nov, 19",
    "receivedDateUF": "2026-11-19 00:00:00.000000",
    "receivedMode": "Fax",
    "receivedmodeid": 2,
    "recordspagecount": 0,
    "reportPeriod": "",
    "requestProcessStart": "2026-11-26",
    "requestType": "general",
    "requeststatuslabel": "open",
    "selectedMinistries": [
        {
            "code": "ECC",
            "id": 3,
            "name": "Ministry of Education and Child Care",
            "selected": "true"
        }
    ],
    "sitemap_pages": "",
    "stateTransition": [
        {
            "created_at": "2026-11-30 22:20:45.181965",
            "status": "Open",
            "version": 6
        },
        {
            "created_at": "2026-11-30 22:20:41.605381",
            "status": "Call For Records",
            "version": 5
        },
        {
            "created_at": "2026-11-30 22:20:28.827906",
            "status": "Records Review",
            "version": 4
        },
        {
            "created_at": "2026-11-30 22:19:35.441837",
            "status": "Call For Records",
            "version": 3
        },
        {
            "created_at": "2026-11-30 21:54:42.510875",
            "status": "Open",
            "version": 1
        }
    ],
    "subjectCode": "",
    "toDate": "",
    "userrecordslockstatus": null
};

test("ensure correct/new missing app fee confirmation modal is rendered when missing app fee data id and changing state to open", () => {
    const handleModal = jest.fn();
    const isMissingAppFeeData = true;
    render(<ConfirmationModal 
        requestId={mockRequest.requestId}
        openModal={true}
        handleModal={handleModal}
        state={"open"}
        saveRequestObject={mockRequest}
        isOITeam={false}
        isMissingAppFeeData={isMissingAppFeeData}
    />)
    expect(screen.getByText("Unable to move the request to Open state until Application Fee details have been updated")).toBeInTheDocument();
});
test("ensure user can change state to open when app fee data id is not missing", () => {
    const handleModal = jest.fn();
    const isMissingAppFeeData = false;
    render(<ConfirmationModal 
        requestId={mockRequest.requestId}
        openModal={true}
        handleModal={handleModal}
        state={"open"}
        saveRequestObject={mockRequest}
        isOITeam={false}
        isMissingAppFeeData={isMissingAppFeeData}
    />)
    const saveButton = screen.getByText("Save Change");
    expect(screen.getByText("Are you sure you want to Open this request?")).toBeInTheDocument();
    fireEvent.click(saveButton);
    expect(handleModal).toHaveBeenCalled();
    expect(handleModal.mock.calls[0][0]).toBe(true);
});
test("ensure user cannot change state to open when app fee data id is missing", () => {
    const handleModal = jest.fn();
    const isMissingAppFeeData = true;
    render(<ConfirmationModal 
        requestId={mockRequest.requestId}
        openModal={true}
        handleModal={handleModal}
        state={"Open"}
        saveRequestObject={mockRequest}
        isOITeam={false}
        isMissingAppFeeData={isMissingAppFeeData}
    />)
    const saveButton = screen.getByText("Save Change");
    expect(screen.getByText("Unable to move the request to Open state until Application Fee details have been updated")).toBeInTheDocument();
    fireEvent.click(saveButton);
    expect(handleModal).not.toHaveBeenCalled();
});
test("ensure save button is disabled in new confirmation modal when app fee data id is missing", () => {
    const handleModal = jest.fn();
    const isMissingAppFeeData = true;
    render(<ConfirmationModal 
        requestId={mockRequest.requestId}
        openModal={true}
        handleModal={handleModal}
        state={"Open"}
        saveRequestObject={mockRequest}
        isOITeam={false}
        isMissingAppFeeData={isMissingAppFeeData}
    />)
    const saveButton = screen.getByText("Save Change");
    expect(saveButton).toBeDisabled();
});