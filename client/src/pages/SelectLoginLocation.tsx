import { useEffect, useMemo, useState } from "react";
import { useLocation } from "wouter";
import { useAuth, type LoginLocationOption } from "@/context/AuthContext";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { useToast } from "@/hooks/use-toast";
import { Loader2, MapPin } from "lucide-react";

export default function SelectLoginLocation() {
  const { user, setActiveLoginLocation, logout, refreshUser } = useAuth();
  const [, setLocation] = useLocation();
  const { toast } = useToast();
  const [locations, setLocations] = useState<LoginLocationOption[]>(
    user?.availableLocations ?? [],
  );
  const [selectedId, setSelectedId] = useState<string>(
    user?.activeLoginLocationId ?? user?.availableLocations?.[0]?.id ?? "",
  );
  const [loadingList, setLoadingList] = useState(locations.length === 0);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (user?.isAdmin) {
      setLocation("/welcome");
      return;
    }
    if (user && !user.needsLocationSelection && user.activeLoginLocationId) {
      setLocation("/welcome");
    }
  }, [user, setLocation]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch("/api/auth/locations", { credentials: "include" });
        if (!res.ok) return;
        const data = (await res.json()) as { locations?: LoginLocationOption[] };
        if (cancelled) return;
        const list = Array.isArray(data.locations) ? data.locations : [];
        setLocations(list);
        if (!selectedId && list[0]?.id) setSelectedId(list[0].id);
      } catch {
        /* ignore */
      } finally {
        if (!cancelled) setLoadingList(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const sorted = useMemo(
    () =>
      [...locations].sort((a, b) => {
        if (a.assignment !== b.assignment) return a.assignment === "Primary" ? -1 : 1;
        return String(a.name).localeCompare(String(b.name));
      }),
    [locations],
  );

  async function onContinue() {
    setError(null);
    if (!selectedId) {
      setError("Select an Active Login Location to continue.");
      return;
    }
    setSubmitting(true);
    try {
      const result = await setActiveLoginLocation(selectedId);
      if (!result.ok) {
        setError(result.error ?? "Failed to set Active Login Location");
        return;
      }
      await refreshUser();
      toast({
        title: "Active Login Location set",
        description: result.message ?? "You can switch location later from the header menu.",
      });
      setLocation("/welcome");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-muted/40 p-4">
      <Card className="w-full max-w-lg shadow-sm">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-xl">
            <MapPin className="h-5 w-5 text-primary" />
            Select Active Login Location
          </CardTitle>
          <CardDescription>
            Choose the location for this session. Operations and reports are scoped to the Active Login
            Location until you switch.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {error ? (
            <Alert variant="destructive">
              <AlertTitle>Unable to continue</AlertTitle>
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          ) : null}

          {loadingList ? (
            <div className="flex items-center justify-center py-10 text-muted-foreground">
              <Loader2 className="h-5 w-5 animate-spin mr-2" />
              Loading locations…
            </div>
          ) : sorted.length === 0 ? (
            <Alert>
              <AlertTitle>No locations assigned</AlertTitle>
              <AlertDescription>
                Your employee record has no Primary Posting or Additional Charge location. Contact an
                administrator.
              </AlertDescription>
            </Alert>
          ) : (
            <RadioGroup value={selectedId} onValueChange={setSelectedId} className="space-y-2">
              {sorted.map((loc) => (
                <label
                  key={loc.id}
                  htmlFor={`loc-${loc.id}`}
                  className="flex items-start gap-3 rounded-md border p-3 cursor-pointer hover:bg-muted/50 has-[:checked]:border-primary has-[:checked]:bg-primary/5"
                >
                  <RadioGroupItem value={loc.id} id={`loc-${loc.id}`} className="mt-1" />
                  <div className="min-w-0 flex-1">
                    <Label htmlFor={`loc-${loc.id}`} className="font-medium cursor-pointer">
                      {loc.name}
                      {loc.code ? (
                        <span className="text-muted-foreground font-normal"> ({loc.code})</span>
                      ) : null}
                    </Label>
                    <p className="text-xs text-muted-foreground mt-0.5">
                      {loc.type}
                      {" · "}
                      {loc.assignment}
                      {loc.section ? ` · ${loc.section}` : ""}
                    </p>
                  </div>
                </label>
              ))}
            </RadioGroup>
          )}

          <div className="flex flex-col sm:flex-row gap-2 pt-2">
            <Button
              className="flex-1"
              onClick={() => void onContinue()}
              disabled={submitting || sorted.length === 0 || !selectedId}
              data-testid="button-continue-location"
            >
              {submitting ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : null}
              Continue
            </Button>
            <Button
              variant="outline"
              onClick={() => void logout()}
              disabled={submitting}
              data-testid="button-logout-location"
            >
              Sign out
            </Button>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
