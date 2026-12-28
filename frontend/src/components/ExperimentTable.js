import DataTable from "react-data-table-component";
import React from "react";
import axios from "axios";
import {
  SEARCH_API,
  tableStyle,
  capitalizeFirstLetter,
} from "../utils/config_data";

function ExperimentTable({ labName, onBack }) {
  const [pending, setPending] = React.useState(true);
  const [rows, setRows] = React.useState([]);
  const [columns, setColumns] = React.useState([]);
  const [title, setTitle] = React.useState("Deployed Experiments");

  React.useEffect(() => {
    const get = async () => {
      try {
        const response = await axios.get(
          SEARCH_API +
            "/get_deployed_labs?repoName=" +
            labName
        );
        console.log(response.data);
        const { experimentList, labName: labname } = response.data;
        let newColumns = [];
        for (let key in experimentList[0]) {
          newColumns.push({
            name: capitalizeFirstLetter(key),
            selector: (row) => row[key],
            sortable: true,
            wrap: true,
            center: true,
          });
        }
        setColumns(newColumns);

        setRows(
          experimentList.map((exp, index) => ({
            ...exp,
            deploy: exp.deploy.toString(),
            repo: (
              <a
                href={exp.repo}
                target="_blank"
                rel="noopener noreferrer"
                className="table-link"
              >
                {exp.repo}
              </a>
            ),
          }))
        );
        setTitle(labname);
      } catch (err) {
        console.log(err);
      } finally {
        setPending(false);
      }
    };
    get();
  }, []);
  return (
    <div className="flex flex-1 flex-col overflow-auto">
      <div className="flex flex-col gap-2 px-6 pt-4 pb-3">
        {onBack && (
          <button type="button" className="exp-back" onClick={onBack}>
            <span aria-hidden="true">←</span> Back to Labs and Experiments
          </button>
        )}
        <h1 className="page-h">{title}</h1>
        <p className="page-sub">Experiments deployed in this lab.</p>
      </div>
      <div className="px-6 pb-6">
      <DataTable
        columns={columns}
        data={rows}
        progressPending={pending}
        customStyles={tableStyle}
        fixedHeader
        fixedHeaderScrollHeight="calc(100vh - 190px)"
        pagination
      />
      </div>
    </div>
  );
}

export default ExperimentTable;
