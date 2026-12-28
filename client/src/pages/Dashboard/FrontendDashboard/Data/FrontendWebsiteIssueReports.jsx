import PageFrame from "../../../../components/Pages/PageFrame";
import PrimaryButton from "../../../../components/PrimaryButton";
import DataTable from "../../../../components/Tables/DataTable";

const FrontendWebsiteIssueReports = () => {
  const columns = [
    { key: "id", header: "Sr No" },
    { key: "dueBy", header: "Due By" },
    { key: "clientName", header: "Client Name" },
    { key: "issue", header: "Issue" },
    { key: "department", header: "Department" },
    { key: "status", header: "Status" },
    {
      key: "priority",
      header: "Priority",
      render: (row) => (
        <div className="flex items-center">
          <span className={`w-2 h-2 rounded-full mr-2 ${row.priority === "Low" ? "bg-green-500" : row.priority === "Medium" ? "bg-yellow-500" : "bg-red-500"}`}></span>
          {row.priority}
        </div>
      ),
    },
  ];

  const rows = [
    { id: 1, dueBy: "07-02-2025", clientName: "Dane John", issue: "Website is down", department: "IT", status: "Open", priority: "Low" },
    { id: 2, dueBy: "08-02-2025", clientName: "Alice Smith", issue: "Links are not working", department: "HR", status: "Open", priority: "Medium" },
    { id: 3, dueBy: "09-02-2025", clientName: "Bob Brown", issue: "Domain is expired", department: "Administration", status: "Assigned", priority: "High" },
    { id: 4, dueBy: "10-02-2025", clientName: "Charlie Davis", issue: "Website is down", department: "Sales", status: "Closed", priority: "Low" },
    { id: 5, dueBy: "11-02-2025", clientName: "Eve Foster", issue: "Domain is expired", department: "Finance", status: "Open", priority: "High" },
    { id: 6, dueBy: "12-02-2025", clientName: "Frank Green", issue: "Website is down", department: "IT", status: "Paused", priority: "Medium" },
    { id: 7, dueBy: "13-02-2025", clientName: "Grace Hill", issue: "Links are not working", department: "Sales", status: "Open", priority: "Low" },
    { id: 8, dueBy: "14-02-2025", clientName: "Henry Ivy", issue: "Domain is expired", department: "IT", status: "Open", priority: "High" },
    { id: 9, dueBy: "15-02-2025", clientName: "Irene Jacobs", issue: "Website is down", department: "Administration", status: "Closed", priority: "Medium" },
    { id: 10, dueBy: "16-02-2025", clientName: "Jack King", issue: "Website is down", department: "HR", status: "Assigned", priority: "Low" },
    { id: 11, dueBy: "17-02-2025", clientName: "Karen Lewis", issue: "Links are not working", department: "Finance", status: "Open", priority: "High" },
    { id: 12, dueBy: "18-02-2025", clientName: "Leo Martin", issue: "Domain is expired", department: "Administration", status: "Closed", priority: "Medium" },
    { id: 13, dueBy: "19-02-2025", clientName: "Mona Nash", issue: "Domain is expired", department: "Sales", status: "Unassigned", priority: "Low" },
  ];

  return (
    <div className="flex flex-col gap-8">
      <PageFrame>
        <h3 className="mb-3 text-sm font-pmedium text-slate-900">Website Issue Reports</h3>
        <DataTable
          rows={rows}
          rowKey={(row) => row.id}
          columns={columns}
          emptyText="No data"
          actions={() => <PrimaryButton title="View Details" handleSubmit={() => {}} />}
        />
      </PageFrame>
    </div>
  );
};

export default FrontendWebsiteIssueReports;
