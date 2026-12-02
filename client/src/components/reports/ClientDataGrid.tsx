import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { sliceClientReport } from "@/lib/clientReportSlice";
import { ReportDataTable, type ReportPagedParams, type ReportTableColumn } from "./ReportDataTable";

export interface ClientDataGridProps {
  columns: ReportTableColumn[];
  /** Full row set; filtering, sort, and pagination run in the browser. */
  sourceRows: Record<string, unknown>[];
  /** If set, search only these keys (recommended when rows include React nodes). */
  searchKeys?: string[];
  searchPlaceholder?: string;
  defaultSortKey: string;
  defaultSortDir?: "asc" | "desc";
  isLoading?: boolean;
  emptyMessage?: string;
  /** When this value changes, the grid resets to page 1 (e.g. filters, query URL). */
  resetPageDependency?: unknown;
  /**
   * Layout mode:
   * - scroll (default): table may overflow horizontally with synced scrollbars
   * - fit: constrain to container width (no horizontal scroll; cells wrap/truncate)
   */
  layout?: "scroll" | "fit";
  toolbarExtra?: ReactNode;
  /** Notify parent when search/sort/page params change (e.g. for export filters). */
  onParamsChange?: (params: ReportPagedParams) => void;
  /** Immediate search-box text (before debounce) — use for export URLs. */
  onSearchDraftChange?: (q: string) => void;
}

/**
 * Report-style grid for client-loaded lists: synced horizontal scroll, sticky header,
 * search, sort (first click desc), pagination 25/50/All.
 *
 * Remount with `key={...}` when the parent needs a full reset (e.g. tab switch).
 */
export function ClientDataGrid({
  columns,
  sourceRows,
  searchKeys,
  searchPlaceholder = "Search…",
  defaultSortKey,
  defaultSortDir = "desc",
  isLoading = false,
  emptyMessage,
  resetPageDependency,
  layout = "scroll",
  toolbarExtra,
  onParamsChange,
  onSearchDraftChange,
}: ClientDataGridProps) {
  const [params, setParams] = useState<ReportPagedParams>({
    page: 1,
    pageSize: 25,
    q: "",
    sortKey: defaultSortKey,
    sortDir: defaultSortDir,
  });
  const paramsRef = useRef(params);
  paramsRef.current = params;
  const onParamsChangeRef = useRef(onParamsChange);
  onParamsChangeRef.current = onParamsChange;

  const mergeParams = useCallback((next: Partial<ReportPagedParams>) => {
    const merged = { ...paramsRef.current, ...next };
    paramsRef.current = merged;
    setParams(merged);
    onParamsChangeRef.current?.(merged);
  }, []);

  useEffect(() => {
    mergeParams({ page: 1 });
  }, [resetPageDependency, mergeParams]);

  const { rows, total } = useMemo(
    () => sliceClientReport(sourceRows, params, searchKeys),
    [sourceRows, params, searchKeys],
  );

  const totalPages =
    params.pageSize === "all" ? 1 : Math.max(1, Math.ceil(total / params.pageSize));

  useEffect(() => {
    if (total > 0 && params.page > totalPages) {
      mergeParams({ page: totalPages });
    }
  }, [total, totalPages, params.page, mergeParams]);

  return (
    <ReportDataTable
      columns={columns}
      rows={rows}
      total={total}
      params={params}
      onParamsChange={mergeParams}
      isLoading={isLoading}
      searchPlaceholder={searchPlaceholder}
      emptyMessage={emptyMessage}
      layout={layout}
      toolbarExtra={toolbarExtra}
      onSearchDraftChange={onSearchDraftChange}
    />
  );
}
