import React from "react";
import ReactDOM from "react-dom";
import { BrowserRouter } from "react-router-dom";
import axios from "axios";
import App from "./App";
import { BASE_URL, getAccessToken } from "./utils/config_data";

const isApiCall = (config) => {
  const url = config && config.url;
  if (!url) return false;
  // Same-domain setup: API calls are relative paths like /api/lab.
  if (BASE_URL === "") return url.startsWith("/");
  return url.startsWith(BASE_URL);
};

// Send the GitHub sign-in with every axios call to the API.
axios.interceptors.request.use((config) => {
  const token = getAccessToken();
  if (token && isApiCall(config)) {
    config.headers = config.headers || {};
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

// If the API says the sign-in is missing or expired, drop it and go back to
// the public view, which has the Sign in button.
axios.interceptors.response.use(
  (response) => response,
  (error) => {
    if (error.response?.status === 401 && isApiCall(error.config)) {
      localStorage.removeItem("accessToken");
      window.location.href = "/";
    }
    return Promise.reject(error);
  }
);

const root = ReactDOM.createRoot(document.getElementById("root"));

document.title = "Lab Deployment";

root.render(
  <>
    <BrowserRouter>
      <App />
    </BrowserRouter>
  </>
);
