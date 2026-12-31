import React from "react";
import { useState } from "react";
import axios from "axios";
import { validateURL, SEARCH_API } from "../utils/config_data";
import { useDeployLabList } from "../utils/useLabList";
import DatePicker from "react-datepicker";
import "react-datepicker/dist/react-datepicker.css";

const HostingInfoForm = ({ temLab, setModal }) => {
  const [url, setUrl] = useState("");
  const [name, setName] = useState("");
  const [date, setDate] = useState(new Date());
  const [remarks, setRemarks] = useState("");
  // The GitHub handle to tag in the message after the deployment: read from
  // the link (the comment's author, or the issue's), and can be changed.
  const [handle, setHandle] = useState("");
  const [handleEdited, setHandleEdited] = useState(false);
  const [lookup, setLookup] = useState(null);
  const { deployLabList, setDeployLabList } = useDeployLabList();

  React.useEffect(() => {
    const link = url.trim();
    if (!/^https:\/\/github\.com\/[^/]+\/[^/]+\/issues\/\d+/.test(link)) {
      setLookup(null);
      return undefined;
    }
    let stale = false;
    setLookup({ busy: true });
    const timer = setTimeout(async () => {
      try {
        const { data } = await axios.get(`${SEARCH_API}/hosting_request`, { params: { url: link } });
        if (stale) return;
        setLookup({ ok: true, text: `From the ${data.from === "comment" ? "comment" : "issue"} by @${data.handle}` });
        if (!handleEdited) setHandle(data.handle);
        setName((n) => n || data.name || "");
      } catch (error) {
        if (!stale) setLookup({ ok: false, text: error?.response?.data?.msg || "Couldn't read the link from GitHub." });
      }
    }, 500);
    return () => {
      stale = true;
      clearTimeout(timer);
    };
  }, [url, handleEdited]);

  const validateForm = () => {
    const newErrors = {};

    // Validate URL
    if (validateURL(url)) {
      newErrors.url = "URL is required";
    }

    // Validate Name
    if (!name.trim()) {
      newErrors.name = "Name is required";
    }

    // Validate Date
    if (!date) {
      newErrors.date = "Date is required";
    }

    // Return true if there are no errors, else false
    return Object.keys(newErrors).length === 0;
  };

  const handleSubmit = (e) => {
    e.preventDefault();

    const validButton = document.getElementById("valid-label");
    if (validButton) {
      if (validButton.innerText === "Invalid Descriptor") {
        alert("Descriptor is not valid");
        return;
      }
    }

    if (validateForm()) {
      const newLab = {
        ...temLab,
        hostingURL: url,
        hostingRequester: name,
        requesterHandle: handle.trim().replace(/^@/, ""),
        hostingRequestDate: date.toLocaleDateString("en-US", {
          month: "numeric",
          day: "numeric",
          year: "numeric",
        }),
        remarks,
      };
      setDeployLabList([...deployLabList, newLab]);

      setUrl("");
      setName("");
      setHandle("");
      setHandleEdited(false);
      setDate(new Date());
      setModal(false);
      // Reset form fields
    } else {
      alert("Validation error");
    }
  };

  return (
    <div className="host-req absolute top-0 left-0 w-full h-full bg-black bg-opacity-50 h-full flex items-center justify-center z-50">
      <div className="flex flex-col bg-gray-200 h-auto w-3/5 add-lab-container p-2">
        <div className="flex flex-row">
          <h2 className="flex-1 text-2xl text-gray-600 mt-0">
            Hosting Request Information
          </h2>
          <span
            className="text-2xl cursor-pointer hover:text-red-600 active:text-red-800"
            onClick={() => setModal(false)}
          >
            &times;
          </span>
        </div>
        <form className="flex flex-col mb-4" onSubmit={handleSubmit}>
          <div className="flex flex-row">
            <label className="flex items-center w-1/2">
              Hosting Request URL
            </label>
            <input
              type="text"
              id="url"
              name="url"
              className="search-query w-input"
              placeholder="Link to the issue, or to the comment on it"
              value={url}
              onChange={(e) => setUrl(e.target.value)}
            />
          </div>
          <div className="flex flex-row">
            <label className="flex items-center w-1/2">Requester GitHub handle</label>
            <div className="flex flex-col w-full">
              <input
                type="text"
                id="handle"
                name="handle"
                className="search-query w-input"
                placeholder="Filled in from the link, e.g. octocat"
                value={handle}
                onChange={(e) => {
                  setHandle(e.target.value);
                  setHandleEdited(true);
                }}
                spellCheck="false"
                autoComplete="off"
              />
              {lookup && (
                <span className={`host-lookup ${lookup.ok === false ? "bad" : ""}`}>
                  {lookup.busy ? "Reading the link…" : lookup.text}
                </span>
              )}
            </div>
          </div>
          <div className="flex flex-row">
            <label className="flex items-center w-1/2">Requester Name</label>
            <input
              type="text"
              id="name"
              name="name"
              className="search-query w-input"
              placeholder="Enter Requester Name"
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </div>
          <div className="flex flex-row">
            <label className="flex items-center w-1/2">Request Date</label>
            <DatePicker
              className="search-query w-input"
              selected={date}
              onChange={(newDate) => setDate(newDate)}
            />
          </div>

          <div className="flex flex-row">
            <label className="flex items-center w-1/2">Remarks</label>
            <input
              type="text"
              id="name"
              name="name"
              className="search-query w-input"
              placeholder="Remarks if any"
              value={remarks}
              onChange={(e) => setRemarks(e.target.value)}
            />
          </div>
          <button type="submit" className="submit-button w-button w-32">
            Add to deploy
          </button>
        </form>
        <div className="flex flex-row"></div>
      </div>
    </div>
  );
};

export default HostingInfoForm;
