import React, {useEffect, useState}from "react";
import { Redirect, Route } from "react-router-dom";
import { useDispatch, useSelector } from "react-redux";
import "semantic-ui-css/semantic.min.css";
import UserService from "../../services/UserService";
import { fetchUserPreferences } from "../../apiManager/services/FOI/foiUserPreferenceServices";
import { setUserAuth } from "../../actions/bpmActions";
import Loading from "../../containers/Loading";
import FOIHeader from "./Header";
import { Dashboard, MinistryDashboard } from "./Dashboard";
import FOIRequest  from "./FOIRequest";
import MinistryReview from "./FOIRequest/MinistryReview/MinistryReview";
import { isMinistryLogin } from '../../helper/FOI/helper';
import UnAuthorized from "./UnAuthorized";
import Admin from "./Admin";
import AnnouncementAdmin from "./Admin/Announcements/AnnouncementAdmin";
import { announcementFeatureEnabled } from "../../constants/FOI/announcementConfig";
import Divisions from "./Admin/Divisions";
import ApplicantProfileModal from "./FOIRequest/ApplicantProfile/ApplicantProfileModal";


const FOIAuthenticateRouting = React.memo((props) => {
  const dispatch = useDispatch();
  const isAuth = useSelector((state) => state.user.isAuthenticated); 

  
  const [applicantProfileModalOpen, setApplicantProfileModalOpen] = useState(false);
  const handleApplicantModalClose = () => {
    setApplicantProfileModalOpen(false);
  }
  const openApplicantProfileModal = () => {
    setApplicantProfileModalOpen(true);
  }

  useEffect(()=>{
    if (props.store) UserService.initKeycloak(props.store, (_err, res) => {
      dispatch(setUserAuth(res.authenticated));
    });
  },[props.store, dispatch]);
  const userDetail = useSelector(state=> state.user.userDetail);
  const isAuthorized = useSelector(state=> state.user.isAuthorized);
  const session = useSelector(state => state.foiRequests.queueSession);
  const loaded = useSelector(state => state.userPreferences.isLoaded);

  useEffect(() => {
    setApplicantProfileModalOpen(false);
    if (isAuth && isAuthorized && !loaded) dispatch(fetchUserPreferences());
  }, [isAuth, isAuthorized, loaded, session, dispatch]);

  let isMinistry = false;
  if (Object.entries(userDetail).length !== 0) {
    const userGroups = userDetail && userDetail.groups.map(group => group.slice(1));
    isMinistry = isMinistryLogin(userGroups);
  }
  return (
      <>
        {isAuth && (!isAuthorized || loaded) && Object.entries(userDetail).length !== 0 ? (
          isAuthorized ? (
            <React.Fragment key={session}>
              <FOIHeader /> 
              <Route exact path="/foi/dashboard">
                  {isMinistry ? (
                  <MinistryDashboard userDetail={userDetail} />
                  ) : (
                  <Dashboard userDetail={userDetail} />
                  )}
              </Route>
              <Route path="/foi/reviewrequest/:requestId">
                <FOIRequest userDetail={userDetail} openApplicantProfileModal={openApplicantProfileModal} />
              </Route>
              <Route path="/foi/addrequest">
                <FOIRequest  userDetail={userDetail} openApplicantProfileModal={openApplicantProfileModal}/>
              </Route>
              <Route path="/foi/foirequests/:requestId/ministryrequest/:ministryId">
                <FOIRequest userDetail={userDetail} openApplicantProfileModal={openApplicantProfileModal}/>
              </Route>
              <Route path="/foi/historicalrequest/:requestId">
                <FOIRequest userDetail={userDetail} />
              </Route>
              <Route path="/foi/ministryreview/:requestId/ministryrequest/:ministryId">
                <MinistryReview userDetail={userDetail} />
              </Route>
              <Route path="/foi/admin/divisions">
                <Divisions userDetail={userDetail} />
              </Route>
              {announcementFeatureEnabled && (
                <Route exact path="/foi/admin/announcements">
                  <AnnouncementAdmin userDetail={userDetail} />
                </Route>
              )}
              <Route exact path="/foi/admin">
                <Admin userDetail={userDetail} />
              </Route>
              <Route exact path={["/foi", "/foi/dashboard/"]}>
                <Redirect to="/foi/dashboard"/>
              </Route>
              <ApplicantProfileModal
                modalOpen={applicantProfileModalOpen}
                handleModalClose={handleApplicantModalClose}
              />
            </React.Fragment>
          ) : (
            <Route path="/foi">
              <FOIHeader  unauthorized={true}/> 
              <UnAuthorized />
            </Route>
          )
        ) : (
          <Loading />
        )} 
      </>
    );
})

export default FOIAuthenticateRouting;
