// App.js or your main component where routes are defined
import React from "react";
// import { HashRouter as Router, Route, Routes } from "react-router-dom";

import { Routes, Route, Navigate } from "react-router-dom";
// import Callback from "./Callback";
import Protected from "./Protected";
import Callback from "./Callback";
import SignIn from "./components/SignIn";
import Main from "./Main";
import { getAccessToken } from "./utils/config_data";

// The home page: the public Summary and Labs and Experiments for everyone;
// someone already signed in goes on to the full app.
const Home = () => (getAccessToken() ? <Navigate to="/dashboard" replace /> : <Main publicView />);

const Test = () => {
  return (
    <div>
      <h1 className="text-4xl font-bold text-center m-4">Workflow App</h1>
      tesing
    </div>
  );
};

const App = () => {
  return (
    <Routes>
      <Route path="/" element={<Home />} />
      <Route path="/signin" element={<SignIn />} />
      <Route path="/dashboard" element={<Protected />} />
      <Route path="/callback" element={<Callback />} />
      <Route path="/test" element={<Test />} />
      <Route path="/dashboard/:labname" element={<Protected />} />
    </Routes>
  );
};

export default App;
