import { useMemo, useState } from "react";
import { BriefcaseBusiness, Eye, Loader2, Mail, Pencil, Phone, Power, Target, Users, X } from "lucide-react";
import { statusPillClass } from "../../../lib/status-pill";
import { ValueAddsLeadsTableSkeleton } from "../../../components/ui/Skeleton";
import useLazyRows from "../../../hooks/useLazyRows";
import DataTable from "../../../components/Tables/DataTable";

const formatDateLabel = (value) => {
  if (!value) return "--";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return String(value);
  return date.toLocaleDateString("en-US", {
    month: "short",
    day: "2-digit",
    year: "numeric",
  });
};

const initials = (value) =>
  String(value || "VP")
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0])
    .join("")
    .toUpperCase();

const isActiveStatus = (value) => String(value || "Active").toLowerCase() === "active";

const normalizeFilterValue = (value) => {
  if (value === null || value === undefined || value === "--") return "";
  return String(value).trim();
};

const ValueAddsPartnersTable = ({
  title,
  rows = [],
  columns = [],
  isLoading = false,
  isError = false,
  errorMessage = "",
  emptyMessage = "No matching partners found.",
  tableLabels = {},
  locationColumns,
  splitContact = false,
  companyAfterContact = false,
  tableColumns,
  filterControls = [],
  onEditRow,
  onToggleStatus,
  togglingStatusRowId,
}) => {
  const [search, setSearch] = useState("");
  const [filters, setFilters] = useState({});
  const [selectedRow, setSelectedRow] = useState(null);

  const exactTableColumns = Array.isArray(tableColumns) && tableColumns.length ? tableColumns : null;
  const dropdownFilters = useMemo(
    () => (Array.isArray(filterControls) ? filterControls : []),
    [filterControls],
  );
  const locationColumnDefs = locationColumns || [
    { field: "region", headerName: tableLabels.region || "Region" },
  ];
  const filterOptions = useMemo(() => {
    return dropdownFilters.reduce((optionsByField, filter) => {
      const options = new Set();
      rows
        .filter((row) =>
          dropdownFilters.every((otherFilter) => {
            if (otherFilter.field === filter.field || !filters[otherFilter.field]) return true;
            return normalizeFilterValue(row[otherFilter.field]) === filters[otherFilter.field];
          }),
        )
        .forEach((row) => {
          const value = normalizeFilterValue(row[filter.field]);
          if (value) options.add(value);
        });

      return {
        ...optionsByField,
        [filter.field]: Array.from(options).sort((first, second) =>
          first.localeCompare(second),
        ),
      };
    }, {});
  }, [dropdownFilters, filters, rows]);

  const filteredRows = useMemo(() => {
    const activeFilters = dropdownFilters.filter((filter) => filters[filter.field]);
    const query = search.toLowerCase();
    return rows.filter(
      (row) =>
        activeFilters.every(
          (filter) => normalizeFilterValue(row[filter.field]) === filters[filter.field],
        ) &&
        (!query.trim() ||
          columns.some((column) =>
            String(row[column.field] ?? "").toLowerCase().includes(query),
          )),
    );
  }, [columns, dropdownFilters, filters, rows, search]);

  const { visibleRows, hasMore, loadMoreRef } = useLazyRows(filteredRows);

  const activeCount = rows.filter((row) => isActiveStatus(row.status)).length;
  const inactiveCount = rows.filter((row) => !isActiveStatus(row.status)).length;

  const companyColumn = {
    key: "companyName",
    header: tableLabels.company || "Company",
    render: (row) => row.companyName || "--",
  };
  const tableColumnDefs = exactTableColumns
    ? exactTableColumns.map((column, index) => ({
        key: column.field,
        header: column.headerName,
        cellClassName: column.className,
        render: (row) =>
          index === 0 ? (
            <div className="flex items-center gap-2.5">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-2xl bg-slate-900 text-[10px] font-pmedium text-white shadow-sm">
                {initials(row[column.field])}
              </div>
              <span className="text-[12px] font-pmedium text-slate-900">
                {row[column.field] || "--"}
              </span>
            </div>
          ) : column.field === "email" ? (
            <span className="flex items-center gap-1">
              <Mail size={10} className="text-slate-400" />
              {row.email || "--"}
            </span>
          ) : column.field === "status" ? (
            <span className={statusPillClass(isActiveStatus(row.status) ? "Active" : "Inactive")}>
              {isActiveStatus(row.status) ? "Active" : "Inactive"}
            </span>
          ) : column.field === "contact" || column.field === "phone" ? (
            <span className="flex items-center gap-1">
              <Phone size={10} className="text-slate-400" />
              {row[column.field] || "--"}
            </span>
          ) : column.field === "lastUpdated" ? (
            formatDateLabel(row[column.field])
          ) : (
            String(row[column.field] ?? "--")
          ),
      }))
    : [
        {
          key: "partnerName",
          header: "Partner",
          render: (row) => (
            <div className="flex items-center gap-2.5">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-2xl bg-slate-900 text-[10px] font-pmedium text-white shadow-sm">
                {initials(row.partnerName)}
              </div>
              <span className="text-[12px] font-pmedium text-slate-900">
                {row.partnerName || "--"}
              </span>
            </div>
          ),
        },
        ...(companyAfterContact ? [] : [companyColumn]),
        ...locationColumnDefs.map((column) => ({
          key: column.field,
          header: column.headerName,
          render: (row) => row[column.field] || "--",
        })),
        ...(splitContact
          ? [
              {
                key: "email",
                header: "Email",
                render: (row) => (
                  <span className="flex items-center gap-1">
                    <Mail size={10} className="text-slate-400" />
                    {row.email || "--"}
                  </span>
                ),
              },
              {
                key: "phone",
                header: "Contact",
                render: (row) => (
                  <span className="flex items-center gap-1">
                    <Phone size={10} className="text-slate-400" />
                    {row.phone || "--"}
                  </span>
                ),
              },
            ]
          : [
              {
                key: "contact",
                header: "Contact",
                render: (row) => (
                  <div className="text-[11px] space-y-0.5">
                    <p className="flex items-center gap-1">
                      <Phone size={10} className="text-slate-400" />
                      {row.phone || "--"}
                    </p>
                    <p className="flex items-center gap-1">
                      <Mail size={10} className="text-slate-400" />
                      {row.email || "--"}
                    </p>
                  </div>
                ),
              },
            ]),
        ...(companyAfterContact ? [companyColumn] : []),
        {
          key: "status",
          header: "Status",
          align: "center",
          render: (row) => (
            <span className={statusPillClass(row.status || "Pending")}>
              {row.status || "Pending"}
            </span>
          ),
        },
        {
          key: "lastUpdated",
          header: "Last Updated",
          render: (row) => formatDateLabel(row.lastUpdated),
        },
      ];

  if (isLoading) {
    return <ValueAddsLeadsTableSkeleton />;
  }

  return (
    <div className="flex flex-col gap-4 text-slate-700 font-sans">
      <div data-tour="value-adds-partners-stats" className="grid grid-cols-1 sm:grid-cols-3 gap-3 mb-1 shrink-0">
        {[
          { label: `Total ${title}`, value: rows.length, icon: Target, accent: "border-l-slate-400", textColor: "text-slate-500", bgColor: "bg-slate-50" },
          { label: "Active", value: activeCount, icon: Users, accent: "border-l-emerald-500", textColor: "text-emerald-600", bgColor: "bg-emerald-50" },
          { label: "Inactive", value: inactiveCount, icon: Power, accent: "border-l-rose-500", textColor: "text-rose-600", bgColor: "bg-rose-50" },
        ].map((item) => {
          const Icon = item.icon;
          return (
            <div
              key={item.label}
              className={`bg-white p-5 rounded-[2rem] border border-slate-100 border-l-4 shadow-sm flex justify-between items-center transition-all hover:shadow-md ${item.accent}`}
            >
              <div className="min-w-0">
                <p className={`text-[10px] font-pmedium uppercase tracking-widest mb-1 ${item.textColor}`}>
                  {item.label}
                </p>
                <p className="text-[15px] font-pmedium text-slate-900">{item.value}</p>
              </div>
              <div className={`p-2 rounded-2xl ${item.bgColor} ${item.textColor} shrink-0`}>
                <Icon size={16} />
              </div>
            </div>
          );
        })}
      </div>

      <DataTable
        rows={visibleRows}
        rowKey={(row) => row.id}
        searchValue={search}
        onSearchChange={setSearch}
        searchPlaceholder={`Search ${title.toLowerCase()} partners...`}
        searchInputProps={{ "data-tour": "ag-search" }}
        filtersProps={{ "data-tour": "value-adds-partners-filters" }}
        filters={
          dropdownFilters.length ? (
            <>
              {dropdownFilters.map((filter) => (
                <select
                  key={filter.field}
                  value={filters[filter.field] || ""}
                  onChange={(event) =>
                    setFilters((currentFilters) => ({
                      ...currentFilters,
                      [filter.field]: event.target.value,
                    }))
                  }
                  aria-label={filter.label}
                  className="min-w-[140px] px-3 py-2 bg-white border border-slate-200/60 rounded-lg text-[12px] font-pmedium text-[#0F172A] focus:ring-2 focus:ring-[#2563EB]/20 focus:border-[#2563EB] outline-none transition-all"
                >
                  <option value="">{filter.placeholder || `All ${filter.label}`}</option>
                  {(filterOptions[filter.field] || []).map((option) => (
                    <option key={option} value={option}>
                      {option}
                    </option>
                  ))}
                </select>
              ))}
            </>
          ) : null
        }
        emptyText={
          isError
            ? [`Unable to load ${title.toLowerCase()} partners.`, errorMessage].filter(Boolean).join(" ")
            : emptyMessage
        }
        emptyIcon={Target}
        tableProps={{ "data-tour": "value-adds-partners-table" }}
        columns={tableColumnDefs}
        actions={(row) => (
          <>
            <button
              type="button"
              data-tour="value-adds-partners-row-view"
              onClick={() => setSelectedRow(row)}
              title="View details"
              className="p-1.5 bg-slate-100 text-slate-600 hover:bg-blue-100 hover:text-blue-700 rounded-lg transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/40"
            >
              <Eye size={15} strokeWidth={2.5} />
            </button>
            {onEditRow ? (
              <button
                type="button"
                data-tour="value-adds-partners-row-edit"
                onClick={() => onEditRow(row)}
                title="Edit partner"
                className="p-1.5 bg-slate-100 text-slate-600 hover:bg-blue-100 hover:text-blue-700 rounded-lg transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/40"
              >
                <Pencil size={15} strokeWidth={2.5} />
              </button>
            ) : null}
            {onToggleStatus ? (
              <button
                type="button"
                data-tour="value-adds-partners-row-toggle"
                onClick={() => onToggleStatus(row)}
                disabled={togglingStatusRowId === row.id}
                title={isActiveStatus(row.status) ? "Mark as Inactive" : "Mark as Active"}
                className={`p-1.5 rounded-lg transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/40 disabled:cursor-not-allowed disabled:opacity-60 ${
                  isActiveStatus(row.status)
                    ? "bg-emerald-100 text-emerald-700 hover:bg-rose-100 hover:text-rose-700"
                    : "bg-rose-100 text-rose-700 hover:bg-emerald-100 hover:text-emerald-700"
                }`}
              >
                <Power size={15} strokeWidth={2.5} />
              </button>
            ) : null}
          </>
        )}
      />
      {filteredRows.length > 0 ? (
        <div
          ref={loadMoreRef}
          className="flex items-center justify-center gap-2 text-[11px] font-pmedium text-slate-500"
        >
          {hasMore ? (
            <>
              <Loader2 size={13} className="animate-spin text-slate-400" />
              Loading more partners…
            </>
          ) : (
            `Showing ${visibleRows.length} of ${filteredRows.length} partners`
          )}
        </div>
      ) : null}

      {selectedRow ? (
        <div className="fixed inset-0 bg-[#0F172A]/40 backdrop-blur-sm flex items-center justify-center z-50 p-3" onClick={() => setSelectedRow(null)}>
          <div
            className="bg-white rounded-[2rem] max-w-xl w-full shadow-2xl overflow-hidden flex flex-col max-h-[90vh] border border-white/70"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="p-5 sm:p-6 border-b border-slate-100 bg-blue-50/30 flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-11 h-11 rounded-full flex items-center justify-center text-[12px] font-pmedium shadow-sm shrink-0 bg-[#2563EB] text-white">
                  {initials(selectedRow.partnerName)}
                </div>
                <div className="min-w-0">
                  <h2 className="text-base lg:text-lg font-pmedium tracking-tight text-slate-800 truncate">
                    {selectedRow.partnerName}
                  </h2>
                  <p className="text-[11px] font-pmedium text-slate-500 mt-0.5">{title} Partner</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedRow(null)}
                className="w-8 h-8 bg-white border border-slate-200 rounded-xl flex items-center justify-center text-slate-400 shadow-sm hover:text-slate-700 hover:bg-slate-50 transition-colors shrink-0"
              >
                <X size={16} />
              </button>
            </div>

            <div className="p-5 sm:p-6 space-y-5 overflow-y-auto bg-white">
              <div>
                <h3 className="text-[10px] font-pmedium text-slate-500 uppercase tracking-widest border-b border-slate-100 pb-2 mb-3 flex items-center gap-2">
                  <BriefcaseBusiness size={14} /> Partner Details
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 bg-slate-50/60 p-4 rounded-2xl border border-slate-100">
                  {columns.map((column) => (
                    <div key={column.field}>
                      <p className="text-[9px] text-slate-500 uppercase font-pmedium tracking-widest mb-1">
                        {column.headerName}
                      </p>
                      <p className="text-[12px] font-pmedium text-slate-900 break-words">
                        {column.field === "lastUpdated"
                          ? formatDateLabel(selectedRow[column.field])
                          : String(selectedRow[column.field] ?? "--")}
                      </p>
                    </div>
                  ))}
                </div>
              </div>

              <div>
                <h3 className="text-[10px] font-pmedium text-slate-500 uppercase tracking-widest border-b border-slate-100 pb-2 mb-3">
                  Notes
                </h3>
                <div className="bg-slate-50/60 p-4 rounded-2xl border border-slate-100">
                  <p className="text-[12px] font-pmedium leading-5 text-slate-700">
                    {selectedRow.notes || "--"}
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
};

export default ValueAddsPartnersTable;
