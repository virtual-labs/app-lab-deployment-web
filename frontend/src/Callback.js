// Callback component to handle GitHub redirect
// Callback.js
import React, { useEffect, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import axios from "axios";

import { AUTH_API } from "./utils/config_data";
import { AuthMessage } from "./components/SignIn";

const Callback = () => {
  const location = useLocation();
  const queryParams = new URLSearchParams(location.search);
  const code = queryParams.get("code");
  const navigate = useNavigate();
  const [failed, setFailed] = useState(!code);

  useEffect(() => {
    const handleCallback = async () => {
      if (code) {
        try {
          const response = await axios.post(AUTH_API, { code });
          const accessToken = response.data.access_token;
          localStorage.setItem("accessToken", accessToken);
          navigate("/dashboard");
        } catch (error) {
          setFailed(true);
          console.error("Error exchanging GitHub code for access token", error);
        }
      }
    };

    handleCallback();
  }, [code]);

  if (failed) {
    return (
      <AuthMessage
        title="Sign-in didn't finish"
        text="GitHub's sign-in link may have expired or been used already. Please try again."
        action={
          <a className="btn-p auth-button" href="/">
            Try again
          </a>
        }
      />
    );
  }

  return <AuthMessage title="Signing you in..." text="Checking your GitHub account." />;
};

export default Callback;
