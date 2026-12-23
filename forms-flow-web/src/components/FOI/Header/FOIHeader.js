import React, { useEffect,useState } from "react";
import Badge from '@material-ui/core/Badge';
import {Navbar, Nav} from "react-bootstrap";
import {useDispatch, useSelector} from "react-redux";
import "./foiheader.scss";
import { Container } from "@material-ui/core";
import UserService from "../../../services/UserService";
import { captureSession } from "../../../services/sessionOwnership";
import logo from "../../../assets/FOI/images/logo-banner.png";
import {push} from "connected-react-router";
import Popup from 'reactjs-popup';
import NotificationPopup from "./NotificationPopup/NotificationPopup";
import {
  fetchFOINotifications
} from "../../../apiManager/services/FOI/foiNotificationServices";
import {isMinistryLogin, getMinistryCode, isFoiAdmin} from "../../../helper/FOI/helper";
import io from "socket.io-client";
import {SOCKETIO_CONNECT_URL, SOCKETIO_RECONNECTION_DELAY, SOCKETIO_RECONNECTION_DELAY_MAX, FOI_FLOW_REPORTING_URL, SOCKETIO_CONNECT_NONCE} from "../../../constants/constants";
import { fetchFOIFullAssignedToList } from "../../../apiManager/services/FOI/foiMasterDataServices";
import {setFOIAssignedToListLoader} from "../../../actions/FOI/foiRequestActions";
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faCog } from '@fortawesome/free-solid-svg-icons';
import HelpOutlineIcon from '@mui/icons-material/HelpOutline';

const FOIHeader = React.memo(({unauthorized=false}) => { 

const dispatch = useDispatch(); 
const isAuthenticated = useSelector((state) => state.user.isAuthenticated);
const user = useSelector((state) => state.user.userDetail);
let isMinistry = false;
let ministryCode ="";
let isAdmin = false;
const [screenPosition, setScreenPosition] = useState(0);
const [open, setOpen] = useState(false);
const closeModal = () => setOpen(false);
const openModal = (coordinates) => {
  const screenX = coordinates.pageX;
  setScreenPosition(screenX);
  setOpen(!open);
}
const [messageData, setMessageData] = useState([]);
let foiNotifications = useSelector(state=> state.notifications.foiNotifications);

const userGroups = user?.groups?.map(group => group.slice(1));
isMinistry = isMinistryLogin(userGroups);
ministryCode = getMinistryCode(userGroups);
isAdmin = isFoiAdmin(userGroups);

const queueSession = useSelector(state => state.foiRequests.queueSession);
const username = user?.preferred_username;
useEffect(() => {
  if (unauthorized || !isAuthenticated || !username) return;
  const current = captureSession();
  if (!current()) return;
  let mounted = true;
  const active = () => mounted;
  dispatch(setFOIAssignedToListLoader(true));
  dispatch(fetchFOIFullAssignedToList(undefined, active));
  const socket = io.connect(SOCKETIO_CONNECT_URL, {
    reconnectionDelay: SOCKETIO_RECONNECTION_DELAY || 20000,
    reconnectionDelayMax: SOCKETIO_RECONNECTION_DELAY_MAX || 30000,
    path: '/api/v1/socket.io',
    transports: ['websocket'],
    auth: { userid: username, rkey: SOCKETIO_CONNECT_NONCE, "x-jwt-token": UserService.getToken() }
  });
  const receive = data => {
    if (!mounted || !current()) return;
    setMessageData(previous => data.action === "delete"
      ? previous.filter(msg => msg.notificationid !== data.notificationid)
      : [data, ...previous]);
  };
  const poll = () => { if (mounted && current()) dispatch(fetchFOINotifications(undefined, active)); };
  socket.on(username, receive);
  poll();
  const timer = setInterval(poll, 900000);
  return () => {
    mounted = false;
    clearInterval(timer);
    socket.off(username, receive);
    socket.disconnect();
    if (current()) dispatch(setFOIAssignedToListLoader(false));
  };
}, [dispatch, username, unauthorized, isAuthenticated, queueSession]);

useEffect(() => {     
  if(foiNotifications){
    setMessageData(foiNotifications);
  }
},[foiNotifications]);


 const signout = () => {
    UserService.userLogout(dispatch);
}

const triggerPopup = () => {
  return(
    <> 
    <Badge badgeContent={messageData?.length} color="secondary">
      <i style={{color: open? "#003366" : "white",cursor: "pointer",fontSize: "14px!important"}} className="fa fa-bell-o foi-bell"></i>
    </Badge>
   </>
  )
}

const adminDashboard = (_e) => {
  dispatch(push(`/foi/admin`));
};


  return (
    <div>
    <div className="row ">
    <Navbar collapseOnSelect fixed="top" expand="sm" bg="#036" variant="dark" style={{borderBottom: "2px solid #fcba19"}}>
      <Container className="foiContainer" style={{maxHeight: "45px"}}>
        <Nav className="ml-auto">  
        <div className="col-md-12 col-sm-12">
          <div className="col-md-3 col-sm-4 foiheaderLogosection">
          <a href="/foi/dashboard" alt="British Columbia">
              <img src={logo} alt="Go to the Government of British Columbia website" />
            </a>
          </div>
          <div className="col-md-3 col-sm-4 foiheaderAppNamesection">
          <a href="/foi/dashboard" aria-label="dashboard link">
              <i className='fa fa-home foihomebtn'><h2>FOI</h2></i>
          </a>
          {/* <h2>FOI</h2> */}
          </div>
            <div className="col-md-6 col-sm-4 foiheaderUserStatusSection">
          { isAuthenticated &&
          <>
            <Navbar.Toggle aria-controls="responsive-navbar-nav" className="foiNavBarToggle" />
            <Navbar.Collapse id="responsive-navbar-nav">
              <Nav className="ml-auto">
                <div className="ml-auto banner-right foihamburgermenu">       
                  <ul className="navbar-nav foihamburgermenulist">
                      <li className="nav-item username foinavitem">
                          <span className="navbar-text">  {user.name || user.preferred_username || ""} </span>
                      </li>
                      {isAdmin &&
                        <li className="admin-icon foinavitem">
                          <FontAwesomeIcon icon={faCog} size='1x' onClick={adminDashboard} />
                        </li>
                      }
                      <li className="help-icon foinavitem">
                        <a href={"https://help.foirequests.gov.bc.ca/help-articles"} target="_blank" aria-label="foi-help link">
                          <HelpOutlineIcon style={{fontSize: "21px", color: "white", textDecoration: "none", cursor: "pointer"}} />
                        </a>
                      </li>
                      <li className="report-icon foinavitem">
                        <a href={FOI_FLOW_REPORTING_URL} target="_blank" aria-label="dashboard link">
                          <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" fill="white" class="bi bi-bar-chart-line" viewBox="0 0 16 16">
                              <path d="M11 2a1 1 0 0 1 1-1h2a1 1 0 0 1 1 1v12h.5a.5.5 0 0 1 0 1H.5a.5.5 0 0 1 0-1H1v-3a1 1 0 0 1 1-1h2a1 1 0 0 1 1 1v3h1V7a1 1 0 0 1 1-1h2a1 1 0 0 1 1 1v7h1V2zm1 12h2V2h-2v12zm-3 0V7H7v7h2zm-5 0v-3H2v3h2z"/>
                          </svg>
                        </a>
                      </li>
                      <li className="bell-icon foinavitem" >
                      <div onClick={(e) => openModal(e)} className={`drawer-div ${open && 'notification-popup-drawer'}`}>
                        <Popup className="notification-popup" 
                        role='tooltip'
                        open={open} 
                        onClose={closeModal}
                        trigger={
                          triggerPopup
                        }
                        nested
                        closeOnDocumentClick 
                        contentStyle={{left: `${(screenPosition - 300)}px`}}
                        position={'bottom right'}
                        >
                        <NotificationPopup notifications={messageData} isMinistry ={isMinistry}
                        ministryCode ={ministryCode} ></NotificationPopup>
                        </Popup>
                      </div>
                      </li>
                      <li className="nav-item foinavitem">
                        <button type="button" className="btn btn-primary signout-btn" onClick={signout}>Sign Out</button>
                      </li>
                  </ul>
                </div>
              </Nav>
            </Navbar.Collapse>   
            </>    
          }
          </div>
          </div>
      </Nav>      
    </Container>    
         </Navbar>   
         </div>
         </div>
  );
});
export default FOIHeader;
