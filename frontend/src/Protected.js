import React from "react";
import Main from "./Main";

import { LOGIN_API } from "./utils/config_data";
import { AuthMessage } from "./components/SignIn";

const Protected = () => {
  if (
    localStorage.getItem("accessToken") === null ||
    localStorage.getItem("accessToken") === "undefined"
  ) {
    window.location.href = LOGIN_API;
    console.log("Redirecting to GitHub Login...", LOGIN_API);

    return (
      <AuthMessage
        title="Taking you to GitHub..."
        text="Sign in there, and you'll come straight back here."
      />
    );
  }

  return (
      <Main />
  );
};

export default Protected;
