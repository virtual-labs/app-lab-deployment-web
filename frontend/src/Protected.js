import React from "react";
import Main from "./Main";

import { Navigate } from "react-router-dom";

const Protected = () => {
  if (
    localStorage.getItem("accessToken") === null ||
    localStorage.getItem("accessToken") === "undefined"
  ) {
    // Not signed in: the public view, which has the Sign in button.
    return <Navigate to="/" replace />;
  }

  return (
      <Main />
  );
};

export default Protected;
