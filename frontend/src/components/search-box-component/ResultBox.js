import React from "react";
import { prepareDeployItem } from "../../utils/prepareDeploy";
import ReactLoading from "react-loading";
import HostingInfoForm from "../HostingInfoForm";
import { useCurrentUser } from "../../utils/useCurrentUser";

const ResultBox = ({ result, setPresent, present, inList }) => {
  const { canDeploy } = useCurrentUser();
  const [loading, setLoading] = React.useState(false);

  const [modal, setModal] = React.useState(false);

  const [temLab, setTemLab] = React.useState({});

  const addToList = async (lab) => {
    if (loading) return;
    setLoading(true);
    try {
      setTemLab(await prepareDeployItem(lab));
      setModal(true);
    } catch (err) {
      alert(err.message);
    } finally {
      setLoading(false);
    }
  };
  const handleClick = (event) => {
    event.stopPropagation();
    setPresent(result);
    addToList(result);
  };

  return (
    <div
      className={`result-box ${
        present?.repoName === result?.repoName ? "selected" : ""
      } `}
      onClick={() => {
        setPresent(result);
      }}
    >
      {modal && <HostingInfoForm setModal={setModal} temLab={temLab} />}

      <div className="result-heading flex flex-row">
        <h3 className="heading flex-1">{result.labName}</h3>
      </div>
      <div className="result-page-title">{result.repoName}</div>
      <div className="result-page-url">{result.labLink}</div>
      <p className="paragraph"></p>
      <div className="result-heading flex flex-row">
        {!canDeploy ? null : inList ? (
          <span className="italic tex-base text-gray-500 flex items-center">
            {"Added to deploy"}
          </span>
        ) : (
          <button
            className="add-deploy-button flex flex-row"
            onClick={handleClick}
          >
            Add to deploy
            {loading && (
              <ReactLoading
                className="flex ml-1"
                type="bars"
                color="#1C2B40"
                height={20}
                width={20}
              />
            )}
          </button>
        )}

        <h3 className="heading flex-1">{}</h3>
        <div className="flex flex-row result-box-tag-container">
          <div className={`file-type ${result.src}`}>{result.discipline}</div>
          <div className={`file-type uni`}>{result.university}</div>
        </div>
      </div>
    </div>
  );
};

export default ResultBox;
