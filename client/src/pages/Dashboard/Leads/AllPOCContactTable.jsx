import React, { useEffect, useMemo, useRef, useState } from "react";
import { useInfiniteQuery } from "@tanstack/react-query";
import useAxiosPrivate from "../../../hooks/useAxiosPrivate";
import { NOMADS_API_BASE_URL } from "../../../constants/api";
import { Users, Mail, Building2 } from "lucide-react";
import dayjs from "dayjs";
import { AllPOCContactTableSkeleton } from "../../../components/ui/Skeleton";
import DataTable from "../../../components/Tables/DataTable";

const PAGE_SIZE = 25;
const SEARCH_DEBOUNCE_MS = 700;

const AllPOCContactTable = () => {
  const axios = useAxiosPrivate();
  const [search, setSearch] = useState("");

  const [debouncedSearch, setDebouncedSearch] = useState("");
  const loadMoreRef = useRef(null);

  useEffect(() => {
    const timer = setTimeout(
      () => setDebouncedSearch(search.trim()),
      SEARCH_DEBOUNCE_MS,
    );
    return () => clearTimeout(timer);
  }, [search]);

  const {
    data,
    isPending,
    isError,
    fetchNextPage,
    hasNextPage,
    isFetchingNextPage,
  } = useInfiniteQuery({
    queryKey: ["poc", debouncedSearch],
    initialPageParam: 1,
    queryFn: async ({ pageParam }) => {
      const response = await axios.get(`${NOMADS_API_BASE_URL}/poc/poc`, {
        params: { page: pageParam, limit: PAGE_SIZE, search: debouncedSearch },
      });
      return response.data;
    },
    getNextPageParam: (lastPage) => (lastPage.hasMore ? lastPage.page + 1 : undefined),
    // Keep the current rows on screen while a new search loads.
    placeholderData: (previousData) => previousData,
  });

  const firstPage = data?.pages[0];
  const rows = useMemo(
    () =>
      (data?.pages.flatMap((page) => page.items) ?? []).map((item) => ({
        ...item,
        companyName: item?.company?.companyName || "--",
        submittedAt: dayjs(item.createdAt).format("MMM DD, YYYY"),
      })),
    [data],
  );

  useEffect(() => {
    const node = loadMoreRef.current;
    if (!node || !hasNextPage) return undefined;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0].isIntersecting && !isFetchingNextPage) {
          fetchNextPage();
        }
      },
      { rootMargin: "200px" },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [hasNextPage, isFetchingNextPage, fetchNextPage, rows.length]);

  if (isPending) {
    return <AllPOCContactTableSkeleton />;
  }

  if (isError && !rows.length) {
    return (
      <div className="rounded-2xl border border-slate-100 bg-white py-16 text-center text-sm font-semibold text-red-500">
        Failed to load POC contacts.
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4 text-slate-700 font-sans">
      <div data-tour="poc-quick-stats" className="grid grid-cols-2 md:grid-cols-3 gap-3 shrink-0">
        {[
          { label: "Total POCs", value: firstPage?.counts?.pocs ?? 0, icon: Users, accent: "border-l-slate-400", textColor: "text-slate-500", bgColor: "bg-slate-50" },
          { label: "Companies", value: firstPage?.counts?.companies ?? 0, icon: Building2, accent: "border-l-amber-500", textColor: "text-amber-600", bgColor: "bg-amber-50" },
          { label: "Showing", value: firstPage?.total ?? 0, icon: Mail, accent: "border-l-emerald-500", textColor: "text-emerald-600", bgColor: "bg-emerald-50" },
        ].map((s) => {
          const Icon = s.icon;
          return (
            <div key={s.label} className={`flex items-center justify-between rounded-[2rem] border border-slate-100 border-l-4 bg-white p-5 shadow-sm ${s.accent}`}>
              <div className="min-w-0">
                <p className={`text-[10px] font-pmedium uppercase tracking-widest mb-1 ${s.textColor}`}>{s.label}</p>
                <p className="text-[15px] font-pmedium text-slate-900">{s.value}</p>
              </div>
              <div className={`p-2 rounded-2xl ${s.bgColor} ${s.textColor} shrink-0`}><Icon size={16} /></div>
            </div>
          );
        })}
      </div>

      <DataTable
        rows={rows}
        rowKey={(row, index) => row._id || index}
        minWidth={900}
        searchValue={search}
        onSearchChange={setSearch}
        searchPlaceholder="Search POCs..."
        searchWrapperProps={{ "data-tour": "poc-search" }}
        emptyText="No POC contacts found."
        emptyIcon={Users}
        tableProps={{ "data-tour": "poc-table" }}
        columns={[
          {
            key: "name",
            header: "Name",
            render: (row) => (
              <div className="flex items-center gap-2.5">
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-2xl bg-slate-900 text-[10px] font-pmedium text-white shadow-sm">
                  {(row.name || "P").split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]).join("").toUpperCase()}
                </div>
                <span className="max-w-[160px] truncate text-[12px] font-pmedium text-slate-900">
                  {row.name || "--"}
                </span>
              </div>
            ),
          },
          {
            key: "companyName",
            header: "Company",
            render: (row) => (
              <span className="block max-w-[180px] truncate text-slate-700" title={row.companyName}>
                {row.companyName}
              </span>
            ),
          },
          {
            key: "designation",
            header: "Designation",
            render: (row) => row.designation || "--",
          },
          {
            key: "email",
            header: "Email",
            render: (row) => (
              <span className="block max-w-[200px] truncate text-[11px] text-slate-600" title={row.email}>
                {row.email || "--"}
              </span>
            ),
          },
          {
            key: "submittedAt",
            header: "Submitted",
            render: (row) => (
              <span className="text-[11px] text-slate-500">{row.submittedAt}</span>
            ),
          },
        ]}
      />

      {hasNextPage ? (
        <div
          ref={loadMoreRef}
          className="flex items-center justify-center py-3 text-[11px] font-pmedium uppercase tracking-widest text-slate-400"
        >
          {isFetchingNextPage ? "Loading more contacts..." : "Scroll to load more"}
        </div>
      ) : null}
    </div>
  );
};

export default AllPOCContactTable;
