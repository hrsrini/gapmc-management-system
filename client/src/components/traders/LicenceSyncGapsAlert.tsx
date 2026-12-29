import { useQuery } from "@tanstack/react-query";
import { AlertTriangle } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { useAuth } from "@/context/AuthContext";
import type { LicenceSyncGap } from "@shared/licence-sync-gap";

const SYNC_GAPS_URL = "/api/ioms/traders/licences/sync-gaps";

/** Warns Admin / Head Office when License app licences are missing from this list or have an unrecognised yard. */
export function LicenceSyncGapsAlert() {
  const { user } = useAuth();
  const orgWide =
    Boolean(user?.roles?.some((r) => r.tier === "ADMIN")) || user?.headOfficeCentralBypass === true;
  const { data: gaps = [], isError } = useQuery<LicenceSyncGap[]>({
    queryKey: [SYNC_GAPS_URL],
    queryFn: async () => {
      const res = await fetch(SYNC_GAPS_URL, { credentials: "include", cache: "no-store" });
      if (!res.ok) throw new Error("Failed to compare licences");
      return res.json();
    },
    enabled: orgWide,
    staleTime: 0,
  });

  if (!orgWide) return null;
  if (isError) {
    return (
      <p className="text-xs text-destructive">
        Could not check the License app for missing licences. Reload the page to try again.
      </p>
    );
  }
  if (gaps.length === 0) return null;

  const missing = gaps.filter((g) => g.missing).length;
  const listed = gaps.length - missing;
  const title = [
    missing > 0
      ? `${missing} ${missing === 1 ? "licence" : "licences"} in the License app ${missing === 1 ? "is" : "are"} not shown here`
      : "",
    listed > 0
      ? `${listed} listed ${listed === 1 ? "licence has" : "licences have"} a yard name that is not recognised`
      : "",
  ]
    .filter(Boolean)
    .join("; ");

  return (
    <Alert className="border-amber-600/50">
      <AlertTriangle className="h-4 w-4" />
      <AlertTitle>{title}</AlertTitle>
      <AlertDescription className="space-y-2">
        <p>Correct the licence in the License app and save it. It will then update here.</p>
        <div className="max-h-64 overflow-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b">
                <th className="py-1 pr-3 font-medium">License No</th>
                <th className="py-1 pr-3 font-medium">Application</th>
                <th className="py-1 pr-3 font-medium">Name</th>
                <th className="py-1 pr-3 font-medium">Yard as typed</th>
                <th className="py-1 font-medium">Reason</th>
              </tr>
            </thead>
            <tbody>
              {gaps.map((g, i) => (
                <tr key={`${g.applicationId ?? g.licenceNo ?? ""}-${i}`} className="border-b last:border-0">
                  <td className="py-1 pr-3 font-mono">{g.licenceNo ?? "—"}</td>
                  <td className="py-1 pr-3">{g.applicationId ?? "—"}</td>
                  <td className="py-1 pr-3">{g.name ?? "—"}</td>
                  <td className="py-1 pr-3">{g.yard ?? "(blank)"}</td>
                  <td className="py-1">{g.reason}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </AlertDescription>
    </Alert>
  );
}
