import React, { useEffect } from "react";
import { Route } from "react-router-dom";
import { useDispatch } from "react-redux";
import "semantic-ui-css/semantic.min.css";

import UserService from "../../services/UserService";
import { setUserAuth } from "../../actions/bpmActions";
import Home from "./Home";
import Admin from "./Admin";
import Divisions from "./Admin/Divisions";
import FOIHeader from "./Header";
import { hasBrowserSession } from "../../services/sessionOwnership";

const FOIUnAuthenticateRouting = React.memo((props) => {
  const isAuth = hasBrowserSession();

  const dispatch = useDispatch();

  useEffect(() => {
    if (props.store && isAuth) {
      UserService.initKeycloak(props.store, (_err, res) => {
        dispatch(setUserAuth(res.authenticated));
      });
    }
  }, [props.store, dispatch]);

  return (
    <>
      <Route exact path="/">
        <FOIHeader />
        <Home />
      </Route>
    </>
  );
})

export default FOIUnAuthenticateRouting;
