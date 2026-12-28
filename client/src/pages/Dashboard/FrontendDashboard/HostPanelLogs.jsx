import { useInfiniteQuery } from "@tanstack/react-query";
import { useEffect, useMemo, useRef, useState } from "react";
import useAxiosPrivate from "../../../hooks/useAxiosPrivate";
import humanDate from "../../../utils/humanDateForamt";
import humanTime from "../../../utils/humanTime";
import { Eye, X, Activity, Building2, Users, FileText, Calendar } from "lucide-react";
import PageFrame from "../../../components/Pages/PageFrame";
import dayjs from "dayjs";
import DataTable from "../../../components/Tables/DataTable";

const PAGE_SIZE = 30;
const SEARCH_DEBOUNCE_MS = 700;

const HostPanelLogs = () => {
  const axios = useAxiosPrivate();
  const [selectedLog, setSelectedLog] = useState(null);
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [selectedMonth, setSelectedMonth] = useState("");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const loadMoreRef = useRef(null);

  useEffect(() => {
    const timeout = setTimeout(
      () => setDebouncedSearch(search.trim()),
      SEARCH_DEBOUNCE_MS,
    );
    return () => clearTimeout(timeout);
  }, [search]);

  const {
    data,
    isLoading,
    isError,
    fetchNextPage,
    hasNextPage,
    isFetchingNextPage,
  } = useInfiniteQuery({
    queryKey: ["host-activity-logs", debouncedSearch, selectedMonth, dateFrom, dateTo],
    initialPageParam: 1,
    placeholderData: (previousData) => previousData,
    queryFn: async ({ pageParam }) => {
      const response = await axios.get("/api/logs/host-activity-logs", {
        params: {
          page: pageParam,
          limit: PAGE_SIZE,
          search: debouncedSearch,
          month: selectedMonth,
          dateFrom,
          dateTo,
        },
      });
      return response.data;
    },
    getNextPageParam: (lastPage) =>
      lastPage.hasMore ? lastPage.page + 1 : undefined,
  });

  const rows = useMemo(
    () =>
      (data?.pages.flatMap((page) => page.items) || []).map((item, index) => ({
        ...item,
        srNo: item.srNo || index + 1,
        companyName: item.companyName || "-",
        workspaceName: item.workspaceName || "-",
        user: item.fullName || item.email || "-",
        date: humanDate(item.createdAt),
        time: humanTime(item.createdAt),
        monthKey: dayjs(item.createdAt).format("YYYY-MM"),
        monthLabel: dayjs(item.createdAt).format("MMMM YYYY"),
      })),
    [data],
  );

  const firstPage = data?.pages?.[0];
  const stats = firstPage?.counts ?? {
    total: 0,
    companies: 0,
    users: 0,
    modules: 0,
  };
  const totalMatching = firstPage?.total ?? 0;
  const monthOptions = firstPage?.monthOptions ?? [];

  useEffect(() => {
    const node = loadMoreRef.current;
    if (!node || !hasNextPage) return undefined;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0].isIntersecting && !isFetchingNextPage) {
          fetchNextPage();
        }
      },
      { rootMargin: "250px" },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [hasNextPage, isFetchingNextPage, fetchNextPage, rows.length]);

  const handleMonthChange = (value) => {
    setSelectedMonth(value);
    if (value) {
      setDateFrom("");
      setDateTo("");
    }
  };

  const handleCustomDateChange = (setter) => (event) => {
    setter(event.target.value);
    setSelectedMonth("");
  };

  const clearCustomDates = () => {
    setDateFrom("");
    setDateTo("");
  };

  if (isLoading && !data) {
    return (
      <div className="p-2 lg:p-2.5 min-h-full text-[#0F172A] font-sans text-[12px]">
        <PageFrame>
          <div className="flex flex-col gap-4 animate-pulse">
            <div className="mb-3 space-y-2">
              <div className="h-5 w-32 rounded-lg bg-slate-200" />
              <div className="h-3 w-full max-w-sm rounded-full bg-slate-100" />
            </div>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
              {Array.from({ length: 4 }).map((_, index) => (
                <div key={index} className="bg-white p-5 rounded-[2rem] border border-slate-100 shadow-sm">
                  <div className="h-2.5 w-20 rounded-full bg-slate-200 mb-3" />
                  <div className="h-4 w-10 rounded-full bg-slate-200" />
                </div>
              ))}
            </div>
            <div className="bg-white/80 rounded-2xl border border-slate-100 shadow-sm overflow-hidden min-h-[500px]">
              <div className="p-3 sm:p-4 lg:p-5 border-b border-slate-100/60 bg-slate-50/50">
                <div className="flex flex-col lg:flex-row gap-2.5">
                  <div className="h-10 min-w-[170px] rounded-lg bg-slate-200" />
                  <div className="h-10 min-w-[240px] flex-1 rounded-lg bg-slate-200" />
                  <div className="h-10 min-w-[150px] rounded-lg bg-slate-200" />
                  <div className="h-10 min-w-[150px] rounded-lg bg-slate-200" />
                </div>
              </div>
              <div className="grid grid-cols-8 gap-4 border-b border-slate-100 bg-slate-50/50 px-5 py-4">
                {Array.from({ length: 8 }).map((_, index) => (
                  <div key={index} className="h-2.5 rounded-full bg-slate-200" />
                ))}
              </div>
              <div className="divide-y divide-slate-100/60 px-5">
                {Array.from({ length: 9 }).map((_, rowIndex) => (
                  <div key={rowIndex} className="grid grid-cols-8 gap-4 py-4">
                    {Array.from({ length: 8 }).map((_, columnIndex) => (
                      <div key={columnIndex} className="h-3 w-3/4 rounded-full bg-slate-100" />
                    ))}
                  </div>
                ))}
              </div>
            </div>
          </div>
        </PageFrame>
      </div>
    );
  }

  return (
    <div className="p-2 lg:p-2.5 min-h-full text-[#0F172A] font-sans text-[12px]">
      <PageFrame>
        <div className="flex flex-col gap-4">
          <div className="mb-3 flex flex-col md:flex-row justify-between items-start md:items-end gap-1.5">
            <div>
              <h2 className="text-title font-pmedium text-primary uppercase flex items-center gap-1.5">Host Panel Logs</h2>
              <p className="text-xs font-pmedium text-slate-500 mt-1">Track all host panel activity and user actions across workspaces.</p>
            </div>
          </div>

          <div data-tour="host-panel-logs-stats" className="grid grid-cols-2 md:grid-cols-4 gap-3 shrink-0">
            {[
              { label: "Total Logs", value: stats.total, icon: Activity, accent: "border-l-slate-400", textColor: "text-slate-500", bgColor: "bg-slate-50" },
              { label: "Companies", value: stats.companies, icon: Building2, accent: "border-l-blue-500", textColor: "text-blue-600", bgColor: "bg-blue-50" },
              { label: "Users", value: stats.users, icon: Users, accent: "border-l-amber-500", textColor: "text-amber-600", bgColor: "bg-amber-50" },
              { label: "Modules", value: stats.modules, icon: FileText, accent: "border-l-emerald-500", textColor: "text-emerald-600", bgColor: "bg-emerald-50" },
            ].map((s) => {
              const Icon = s.icon;
              return (
                <div key={s.label} className={`flex items-center justify-between rounded-[2rem] border border-slate-100 border-l-4 bg-white p-5 shadow-sm ${s.accent}`}>
                  <div>
                    <p className={`mb-1 text-[10px] font-pmedium uppercase tracking-widest ${s.textColor}`}>{s.label}</p>
                    <p className="text-[15px] font-pmedium text-slate-900">{s.value}</p>
                  </div>
                  <div className={`rounded-2xl p-2 ${s.bgColor} ${s.textColor}`}><Icon size={16} /></div>
                </div>
              );
            })}
          </div>

          <DataTable
            rows={rows}
            rowKey={(row) => row._id || row.srNo}
            rowHeading={(row, index) =>
              rows[index - 1]?.monthKey !== row.monthKey ? row.monthLabel : null
            }
            minWidth={1000}
            searchValue={search}
            onSearchChange={setSearch}
            searchPlaceholder="Search action, module, company, workspace, user..."
            filters={
              <>
                <select
                  data-tour="host-panel-logs-month-filter"
                  value={selectedMonth}
                  onChange={(event) => handleMonthChange(event.target.value)}
                  className="px-3 py-2.5 bg-white border border-slate-200/60 rounded-lg text-[12px] font-pmedium text-[#0F172A] focus:ring-2 focus:ring-[#2563EB]/20 focus:border-[#2563EB] outline-none transition-all"
                >
                  <option value="">All Months - Recent First</option>
                  {monthOptions.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label} ({option.count})
                    </option>
                  ))}
                </select>
                <div data-tour="host-panel-logs-date-filter" className="flex items-center gap-2">
                  <div className="relative flex-1 sm:flex-none">
                    <Calendar className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" size={13} />
                    <input
                      type="date"
                      aria-label="Logs from date"
                      value={dateFrom}
                      onChange={handleCustomDateChange(setDateFrom)}
                      className="w-full pl-8 pr-3 py-2.5 bg-white border border-slate-200/60 rounded-lg text-[11px] font-pmedium text-slate-700 focus:ring-2 focus:ring-[#2563EB]/20 focus:border-[#2563EB] outline-none transition-all"
                    />
                  </div>
                  <span className="text-slate-400 text-[11px]">to</span>
                  <div className="relative flex-1 sm:flex-none">
                    <Calendar className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" size={13} />
                    <input
                      type="date"
                      aria-label="Logs to date"
                      value={dateTo}
                      onChange={handleCustomDateChange(setDateTo)}
                      className="w-full pl-8 pr-3 py-2.5 bg-white border border-slate-200/60 rounded-lg text-[11px] font-pmedium text-slate-700 focus:ring-2 focus:ring-[#2563EB]/20 focus:border-[#2563EB] outline-none transition-all"
                    />
                  </div>
                  {(dateFrom || dateTo) ? (
                    <button
                      type="button"
                      onClick={clearCustomDates}
                      className="px-2.5 py-2 text-[10px] font-pmedium text-slate-500 hover:text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors"
                    >
                      Clear
                    </button>
                  ) : null}
                </div>
              </>
            }
            emptyText={isError ? "Failed to load logs." : "No logs found."}
            emptyIcon={Activity}
            tableProps={{ "data-tour": "host-panel-logs-table" }}
            columns={[
              { key: "srNo", header: "#" },
              {
                key: "action",
                header: "Action",
                render: (row) => (
                  <button type="button" className="text-blue-600 hover:underline" onClick={() => setSelectedLog(row)}>
                    {row.action || "-"}
                  </button>
                ),
              },
              { key: "module", header: "Module", render: (row) => row.module || "-" },
              {
                key: "companyName",
                header: "Company",
                render: (row) => (
                  <span className="block max-w-[160px] truncate" title={row.companyName}>
                    {row.companyName || "-"}
                  </span>
                ),
              },
              {
                key: "workspaceName",
                header: "Workspace",
                render: (row) => (
                  <span className="block max-w-[140px] truncate" title={row.workspaceName}>
                    {row.workspaceName}
                  </span>
                ),
              },
              { key: "user", header: "User" },
              {
                key: "date",
                header: "Date",
                render: (row) => (
                  <>
                    <span className="block text-[11px]">{row.date}</span>
                    <span className="mt-0.5 block text-[10px] text-slate-400">{row.time}</span>
                  </>
                ),
              },
            ]}
            actionsHeader="View"
            actions={(row) => (
              <button
                type="button"
                title="View log"
                onClick={() => setSelectedLog(row)}
                data-tour="host-panel-logs-view-button"
                className="p-1.5 bg-slate-100 text-slate-600 hover:bg-blue-100 hover:text-blue-700 rounded-lg transition-all"
              >
                <Eye size={15} strokeWidth={2.5} />
              </button>
            )}
          />
          {data ? (
            <p className="px-1 text-[10px] font-pmedium text-slate-400 uppercase tracking-widest">
              Showing {rows.length} of {totalMatching} logs
            </p>
          ) : null}
          {hasNextPage ? (
            <div ref={loadMoreRef} className="py-4 text-center">
              {isFetchingNextPage ? (
                <span role="status" className="text-[11px] font-pmedium uppercase tracking-widest text-slate-400">
                  Loading older logs...
                </span>
              ) : null}
            </div>
          ) : null}
        </div>
      </PageFrame>

      {selectedLog && (
        <div className="fixed inset-0 bg-[#0F172A]/40 backdrop-blur-sm flex items-center justify-center z-50 p-3" onClick={() => setSelectedLog(null)}>
          <div className="bg-white rounded-[2rem] max-w-xl w-full shadow-2xl overflow-hidden flex flex-col max-h-[90vh] border border-white/70" onClick={(e) => e.stopPropagation()}>
            <div className="p-5 sm:p-6 border-b border-slate-100 bg-blue-50/30 flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-11 h-11 rounded-full flex items-center justify-center text-[12px] font-pmedium shadow-sm shrink-0 bg-[#2563EB] text-white"><Eye size={16} /></div>
                <div className="min-w-0">
                  <h2 className="text-base lg:text-lg font-pmedium tracking-tight text-slate-800">View Host Activity</h2>
                  <p className="text-[11px] font-pmedium text-slate-500 mt-0.5">{selectedLog.action}</p>
                </div>
              </div>
              <button type="button" onClick={() => setSelectedLog(null)} className="w-8 h-8 bg-white border border-slate-200 rounded-xl flex items-center justify-center text-slate-400 shadow-sm hover:text-slate-700 hover:bg-slate-50 transition-colors shrink-0"><X size={16} /></button>
            </div>
            <div className="p-5 sm:p-6 space-y-5 overflow-y-auto bg-white">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 bg-slate-50/60 p-4 rounded-2xl border border-slate-100">
                {[
                  ["Action", selectedLog.action],
                  ["Module", selectedLog.module],
                  ["Company", selectedLog.companyName],
                  ["Workspace", selectedLog.workspaceName],
                  ["User", selectedLog.user || selectedLog.fullName],
                  ["Email", selectedLog.email],
                  ["Method", selectedLog.method],
                  ["Status", selectedLog.success === undefined ? null : selectedLog.success ? "Success" : "Failed"],
                  ["Date", selectedLog.createdAt ? `${humanDate(selectedLog.createdAt)} ${humanTime(selectedLog.createdAt)}` : null],
                ]
                  .filter(([, value]) => value !== null && value !== undefined && value !== "" && value !== "-")
                  .map(([label, value]) => (
                    <div key={label}>
                      <p className="text-[9px] text-slate-500 uppercase font-pmedium tracking-widest mb-1">{label}</p>
                      <p className={`text-[12px] font-pmedium ${label === "Status" ? (value === "Success" ? "text-emerald-600" : "text-red-600") : "text-slate-900"}`}>{value}</p>
                    </div>
                  ))}
              </div>

              {selectedLog.payload && Object.keys(selectedLog.payload).length > 0 && (
                <div>
                  <h3 className="text-[10px] font-pmedium text-slate-500 uppercase tracking-widest border-b border-slate-100 pb-2 mb-3">Submitted Data</h3>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 bg-slate-50/60 p-4 rounded-2xl border border-slate-100">
                    {Object.entries(selectedLog.payload)
                      .filter(([key]) => !["__v", "_id", "refreshToken", "password"].includes(key))
                      .map(([key, value]) => {
                        if (value === null || value === undefined || value === "") return null;
                        if (typeof value === "string" && /^[a-f\d]{24}$/i.test(value)) return null;
                        const formatted = Array.isArray(value)
                          ? value.filter((v) => !(typeof v === "string" && /^[a-f\d]{24}$/i.test(v))).map((v) => typeof v === "object" ? JSON.stringify(v) : String(v)).join(", ")
                          : typeof value === "object" ? JSON.stringify(value) : String(value);
                        if (!formatted) return null;
                        const label = key.replace(/([A-Z])/g, " $1").replace(/^./, (s) => s.toUpperCase());
                        return (
                          <div key={label}>
                            <p className="text-[9px] text-slate-500 uppercase font-pmedium tracking-widest mb-1">{label}</p>
                            <p className="text-[12px] font-pmedium text-slate-900 break-all">{formatted}</p>
                          </div>
                        );
                      })}
                  </div>
                </div>
              )}
            </div>
            <div className="p-4 sm:p-5 bg-slate-50 border-t border-slate-100 shrink-0">
              <button type="button" onClick={() => setSelectedLog(null)} className="w-full py-2.5 bg-white border border-slate-200 text-slate-600 rounded-xl font-pmedium text-[12px] hover:bg-slate-100 transition-colors shadow-sm">Close</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default HostPanelLogs;
