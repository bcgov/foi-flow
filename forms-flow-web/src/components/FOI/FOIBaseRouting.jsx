import React from "react";
import { Route, Switch } from "react-router-dom";
import { ToastContainer } from 'react-toastify';
import "react-toastify/dist/ReactToastify.css";

import FOIAuthenticateRouting from "./FOIAuthenticateRouting";
import FOIUnAuthenticateRouting from "./FOIUnAuthenticateRouting";
import FOIDocumentViewRouting from "./FOIDocumentViewRouting";
import AnnouncementDelivery from "./Announcements/AnnouncementDelivery";
import AnnouncementErrorBoundary, { FOIRouteUnavailable } from "./Announcements/AnnouncementErrorBoundary";
import { announcementFeatureEnabled } from "../../constants/FOI/announcementConfig";

const FOIBaseRouting = React.memo(({store}) => {
    return (
      <>
              
              <ToastContainer theme="colored"/>
              {announcementFeatureEnabled && (
                <AnnouncementErrorBoundary>
                  <AnnouncementDelivery />
                </AnnouncementErrorBoundary>
              )}
              <AnnouncementErrorBoundary fallback={<FOIRouteUnavailable />}>
                <Switch>

                <Route path="/foi">
                    <FOIAuthenticateRouting store={store} />
                </Route>
                <Route path="/foidocument">
                    <FOIDocumentViewRouting store={store} />
                </Route>
                <Route path="/admin">
                    <FOIUnAuthenticateRouting store={store} />
                </Route>
                <Route exact path="/">                   
                    <FOIUnAuthenticateRouting store={store}/>
                </Route>

                </Switch>
              </AnnouncementErrorBoundary>
        
      </>
    );
  });
  
  
  export default FOIBaseRouting;
  