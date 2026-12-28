import { useEffect, useMemo, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "wouter";
import { AppShell } from "@/components/layout/AppShell";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { LocalSearchSelect } from "@/components/ui/local-search-select";
import { TraderLicenceSearchSelect } from "@/components/selects/trader-licence-search-select";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { useAuth } from "@/context/AuthContext";
import { useToast } from "@/hooks/use-toast";
import { readApiErrorEnvelope } from "@/lib/queryClient";
import { formatInr } from "@/lib/formatInr";
import { formatInrPdf } from "@shared/format-inr";
import { downloadIomsReceiptPdf, openIomsReceiptPdfInBrowser } from "@/lib/downloadIomsReceiptPdf";
import { parseIndianMobile10Digits } from "@shared/india-validation";
import {
  MARKET_TRANSACTION_CASES,
  isMarketTransactionCaseId,
  type MarketTransactionCalculation,
  type MarketTransactionCaseId,
  type MarketTransactionWizardInput,
} from "@shared/market-transaction-cases";
import { CASE_E_SD_ACCOUNTING_HEAD, parseCaseESdConfig } from "@shared/case-e-security-deposit";
import { formatBankWithBranch } from "@shared/dues-counter-payment";
import { BankSelect } from "@/components/payments/PaymentPreferenceForm";
import { localCalendarYmd, localClockHm } from "@shared/premises-allocation";
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  ClipboardList,
  Download,
  Loader2,
  Package,
  Plus,
  Receipt,
  Trash2,
  Truck,
  User,
} from "lucide-react";

const CASE_IDS: MarketTransactionCaseId[] = ["A", "B", "C", "D", "E", "F", "G"];

type CommodityLineDraft = {
  key: string;
  commodityId: string;
  quantity: string;
  unit: string;
  ratePerUnit: string;
};

type WizardStep = "case" | "party" | "commodities" | "payment";

function emptyLine(): CommodityLineDraft {
  return { key: crypto.randomUUID(), commodityId: "", quantity: "", unit: "Kg", ratePerUnit: "" };
}

function buildPayload(args: {
  caseType: MarketTransactionCaseId;
  entryLocationId: string;
  transactionDate: string;
  transactionTime: string;
  captureMode: string;
  captureLocationText: string;
  vehicleNumber: string;
  vehicleMake: string;
  vehicleCapacityKg: string;
  traderLicenceId: string;
  traderManualName: string;
  traderManualContact: string;
  traderManualAddress: string;
  receiverTraderLicenceId: string;
  feePayer: string;
  sellerType: string;
  farmerType: string;
  farmerName: string;
  farmerKrishiCard: string;
  farmerContact: string;
  farmerAddress: string;
  commoditySource: string;
  placeOfOrigin: string;
  originatingState: string;
  destinationState: string;
  fineAmount: string;
  adminChargesAmount: string;
  collectFine: boolean;
  lines: CommodityLineDraft[];
}): MarketTransactionWizardInput {
  const meta = MARKET_TRANSACTION_CASES[args.caseType];
  return {
    caseType: args.caseType,
    entryLocationId: args.entryLocationId.trim(),
    transactionDate: args.transactionDate.trim(),
    transactionTime: args.transactionTime.trim() || null,
    captureMode: args.captureMode as MarketTransactionWizardInput["captureMode"],
    captureLocationText: args.captureLocationText.trim() || null,
    vehicleNumber: args.vehicleNumber.trim() || null,
    vehicleMake: args.vehicleMake.trim() || null,
    vehicleCapacityKg: args.vehicleCapacityKg.trim() ? Number(args.vehicleCapacityKg) : null,
    // Only send traders the case asks for; a pick left over from another case must not be saved.
    traderLicenceId: (meta.requiresTraderLicence && args.traderLicenceId.trim()) || null,
    traderManualName: (meta.requiresManualTrader && args.traderManualName.trim()) || null,
    // Case E asks for the name only.
    traderManualContact: (args.caseType === "C" && args.traderManualContact.trim()) || null,
    traderManualAddress: (args.caseType === "C" && args.traderManualAddress.trim()) || null,
    receiverTraderLicenceId: (meta.requiresReceiverTrader && args.receiverTraderLicenceId.trim()) || null,
    feePayer: (args.feePayer as MarketTransactionWizardInput["feePayer"]) || null,
    sellerType: (args.sellerType as MarketTransactionWizardInput["sellerType"]) || null,
    farmerType: (args.farmerType as MarketTransactionWizardInput["farmerType"]) || null,
    farmerName: args.farmerName.trim() || null,
    farmerKrishiCard: args.farmerKrishiCard.trim() || null,
    farmerContact: args.farmerContact.trim() || null,
    farmerAddress: args.farmerAddress.trim() || null,
    commoditySource: (args.commoditySource as MarketTransactionWizardInput["commoditySource"]) || null,
    placeOfOrigin: args.placeOfOrigin.trim() || null,
    originatingState: args.originatingState.trim() || null,
    destinationState: args.destinationState.trim() || null,
    fineAmount: args.fineAmount.trim() ? Number(args.fineAmount) : undefined,
    // Case E: SD/admin come from market fee + system_config (not client entry).
    securityDepositAmount: undefined,
    adminChargesAmount: meta.usesSecurityDeposit
      ? undefined
      : args.adminChargesAmount.trim()
        ? Number(args.adminChargesAmount)
        : undefined,
    collectFine: args.collectFine,
    commodities: args.lines
      .filter((l) => l.commodityId.trim() && Number(l.quantity) > 0)
      .map((l) => ({
        commodityId: l.commodityId.trim(),
        quantity: Number(l.quantity),
        unit: l.unit.trim() || "Kg",
        ratePerUnit: Number(l.ratePerUnit || 0),
      })),
  };
}

const STEPS: { id: WizardStep; label: string; icon: typeof User }[] = [
  { id: "case", label: "Case", icon: ClipboardList },
  { id: "party", label: "Party", icon: User },
  { id: "commodities", label: "Commodities", icon: Package },
  { id: "payment", label: "Payment", icon: Receipt },
];

export default function MarketTransactionWizard() {
  const { can } = useAuth();
  const canCreate = can("M-04", "Create");
  const { toast } = useToast();
  const queryClient = useQueryClient();

  const [step, setStep] = useState<WizardStep>("case");
  const [caseType, setCaseType] = useState<MarketTransactionCaseId>("A");
  const [entryLocationId, setEntryLocationId] = useState("");
  const [transactionDate, setTransactionDate] = useState(() => localCalendarYmd());
  const [transactionTime, setTransactionTime] = useState(() => localClockHm());
  const [captureMode, setCaptureMode] = useState("Normal");
  const [captureLocationText, setCaptureLocationText] = useState("");
  const [vehicleNumber, setVehicleNumber] = useState("");
  const [vehicleMake, setVehicleMake] = useState("");
  /** Filled from vehicle category master; not shown on Party step (removed from UI). */
  const [vehicleCapacityKg, setVehicleCapacityKg] = useState("");
  const [traderLicenceId, setTraderLicenceId] = useState("");
  const [traderManualName, setTraderManualName] = useState("");
  const [traderManualContact, setTraderManualContact] = useState("");
  const [traderManualAddress, setTraderManualAddress] = useState("");
  const [receiverTraderLicenceId, setReceiverTraderLicenceId] = useState("");
  const [feePayer, setFeePayer] = useState("Originator");
  /** Screenshot default: Trader + Outside State. */
  const [sellerType, setSellerType] = useState("Trader");
  const [farmerType, setFarmerType] = useState<"Local" | "OutsideState">("OutsideState");
  const [farmerName, setFarmerName] = useState("NA");
  const [farmerKrishiCard, setFarmerKrishiCard] = useState("NA");
  const [farmerContact, setFarmerContact] = useState("NA");
  const [farmerAddress, setFarmerAddress] = useState("NA");
  const [selectedFarmerId, setSelectedFarmerId] = useState("");
  const [commoditySource, setCommoditySource] = useState("OutsideState");
  const [placeOfOrigin, setPlaceOfOrigin] = useState("");
  const [originatingState, setOriginatingState] = useState("");
  const [destinationState, setDestinationState] = useState("");
  const [fineAmount, setFineAmount] = useState("");
  const [adminChargesAmount, setAdminChargesAmount] = useState("");
  const [collectFine, setCollectFine] = useState(false);
  const [lines, setLines] = useState<CommodityLineDraft[]>([emptyLine()]);
  const [paymentMode, setPaymentMode] = useState("Cash");
  const [chequeNo, setChequeNo] = useState("");
  const [bankName, setBankName] = useState("");
  const [branchName, setBranchName] = useState("");
  const [chequeDate, setChequeDate] = useState("");
  const [utrNo, setUtrNo] = useState("");
  const [transactionNo, setTransactionNo] = useState<string | null>(null);
  const [calculation, setCalculation] = useState<MarketTransactionCalculation | null>(null);
  const [receiptResult, setReceiptResult] = useState<{ receiptId: string; receiptNo: string } | null>(null);
  const [receiptDownloading, setReceiptDownloading] = useState(false);
  const [prefillApplied, setPrefillApplied] = useState(false);
  /** True when opened via licence detail → Transaction (trader must stay read-only). */
  const [traderLockedFromLicencePage, setTraderLockedFromLicencePage] = useState(false);
  const preferredEntryYardRef = useRef<string>("");

  const meta = MARKET_TRANSACTION_CASES[caseType];

  // Prefill from licence detail: ?caseType=A|B&traderLicenceId=&step=party
  // Entry location is resolved from the signed-in user's yard scope (see sync below).
  useEffect(() => {
    if (prefillApplied || typeof window === "undefined") return;
    const sp = new URLSearchParams(window.location.search);
    const caseRaw = String(sp.get("caseType") ?? "").trim().toUpperCase();
    const licId = String(sp.get("traderLicenceId") ?? "").trim();
    const preferredYard = String(sp.get("entryLocationId") ?? "").trim();
    const stepRaw = String(sp.get("step") ?? "").trim().toLowerCase();
    const dateRaw = String(sp.get("transactionDate") ?? "").trim().slice(0, 10);
    let applied = false;
    if (isMarketTransactionCaseId(caseRaw)) {
      setCaseType(caseRaw);
      applied = true;
    }
    if (licId) {
      setTraderLicenceId(licId);
      setTraderLockedFromLicencePage(true);
      applied = true;
    }
    if (preferredYard) {
      preferredEntryYardRef.current = preferredYard;
      applied = true;
    }
    if (/^\d{4}-\d{2}-\d{2}$/.test(dateRaw)) {
      setTransactionDate(dateRaw);
      applied = true;
    }
    if (stepRaw === "party" || stepRaw === "commodities" || stepRaw === "payment" || stepRaw === "case") {
      setStep(stepRaw);
      applied = true;
    } else if (licId || isMarketTransactionCaseId(caseRaw)) {
      setStep("party");
      applied = true;
    }
    if (applied) setPrefillApplied(true);
  }, [prefillApplied]);

  async function downloadIssuedReceipt() {
    if (!receiptResult?.receiptId) return;
    setReceiptDownloading(true);
    try {
      await downloadIomsReceiptPdf(receiptResult.receiptId, receiptResult.receiptNo);
      toast({ title: "Receipt downloaded", description: `PDF for ${receiptResult.receiptNo} saved.` });
    } catch (e) {
      toast({
        title: "Download failed",
        description: e instanceof Error ? e.message : "Could not download receipt PDF.",
        variant: "destructive",
      });
    } finally {
      setReceiptDownloading(false);
    }
  }

  useEffect(() => {
    if (caseType === "G") setCaptureMode("FlyingSquad");
    else if (captureMode === "FlyingSquad" || captureMode === "YardInspection") setCaptureMode("Normal");
  }, [caseType, captureMode]);

  const { data: systemConfig } = useQuery<Record<string, string>>({
    queryKey: ["/api/system/config"],
  });
  const caseECfg = useMemo(() => parseCaseESdConfig(systemConfig ?? {}), [systemConfig]);

  useEffect(() => {
    if (caseType === "B" || caseType === "C") setCollectFine(true);
    if (caseType === "E") {
      setAdminChargesAmount(String(caseECfg.adminCharges));
    }
  }, [caseType, caseECfg.adminCharges]);

  const { data: yards = [], isLoading: yardsLoading } = useQuery<
    Array<{ id: string; name: string; code: string }>
  >({
    queryKey: ["/api/yards"],
  });
  const { data: vehicleCategories = [] } = useQuery<
    Array<{ id: string; name: string; capacityKg?: number | null; manufacturerCompany?: string | null }>
  >({
    queryKey: ["/api/ioms/reference/vehicle-categories"],
  });
  const { data: farmers = [] } = useQuery<
    Array<{
      id: string;
      name: string;
      yardId?: string | null;
      farmerCode?: string | null;
      krishiCardNo?: string | null;
      address?: string | null;
      mobile?: string | null;
      village?: string | null;
    }>
  >({
    queryKey: ["/api/ioms/farmers"],
    enabled: meta.requiresFarmer,
  });
  /** `/api/yards` already returns only locations assigned to the signed-in user. */
  const scopedYards = yards;

  const vehicleCategoryOptions = useMemo(
    () =>
      vehicleCategories.map((c) => ({
        value: c.name,
        label: c.capacityKg != null ? `${c.name} (${c.capacityKg} kg)` : c.name,
        keywords: `${c.name} ${c.manufacturerCompany ?? ""} ${c.capacityKg ?? ""}`,
      })),
    [vehicleCategories],
  );

  const farmerOptions = useMemo(
    () =>
      farmers
        .slice()
        .sort((a, b) => a.name.localeCompare(b.name))
        .map((f) => ({
          value: f.id,
          label: f.name,
          keywords: `${f.name} ${f.farmerCode ?? ""} ${f.krishiCardNo ?? ""} ${f.mobile ?? ""} ${f.village ?? ""}`,
        })),
    [farmers],
  );

  /** Commodity source drives read-only Farmer Type + farmer detail defaults. */
  useEffect(() => {
    if (!meta.requiresFarmer) return;
    if (commoditySource === "OutsideState") {
      setFarmerType("OutsideState");
      setSelectedFarmerId("");
      setFarmerName("NA");
      setFarmerKrishiCard("NA");
      setFarmerContact("NA");
      setFarmerAddress("NA");
      return;
    }
    setFarmerType("Local");
    setSelectedFarmerId("");
    setFarmerName("");
    setFarmerKrishiCard("");
    setFarmerContact("");
    setFarmerAddress("");
  }, [commoditySource, meta.requiresFarmer]);

  function applyFarmerFromMaster(farmerId: string) {
    const f = farmers.find((row) => row.id === farmerId);
    if (!f) return;
    setSelectedFarmerId(f.id);
    setFarmerName(f.name ?? "");
    setFarmerKrishiCard(f.krishiCardNo?.trim() || "");
    setFarmerContact(f.mobile?.trim() || "");
    setFarmerAddress(f.address?.trim() || "");
  }

  async function ensureLocalFarmerSavedToMaster(): Promise<void> {
    if (!meta.requiresFarmer || commoditySource !== "Local") return;
    const name = farmerName.trim();
    if (!name || name.toUpperCase() === "NA") return;
    if (selectedFarmerId) return;
    const mobileNorm = parseIndianMobile10Digits(farmerContact);
    const krishi = farmerKrishiCard.trim().toLowerCase();
    const existing =
      (mobileNorm ? farmers.find((f) => (f.mobile ?? "").trim() === mobileNorm) : undefined) ??
      (krishi && krishi !== "na"
        ? farmers.find((f) => (f.krishiCardNo ?? "").trim().toLowerCase() === krishi)
        : undefined) ??
      farmers.find((f) => f.name.trim().toLowerCase() === name.toLowerCase());
    if (existing) {
      setSelectedFarmerId(existing.id);
      return;
    }
    if (!entryLocationId.trim()) return;
    const res = await fetch("/api/ioms/farmers", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify({
        name,
        yardId: entryLocationId.trim(),
        autoFarmerCode: true,
        krishiCardNo: farmerKrishiCard.trim() || null,
        address: farmerAddress.trim() || null,
        village: null,
        taluk: null,
        district: null,
        state: "Goa",
        mobile: mobileNorm,
      }),
    });
    if (!res.ok) {
      const err = (await res.json().catch(() => ({}))) as {
        error?: string;
        details?: { existingFarmerId?: string };
      };
      if (res.status === 409 && err.details?.existingFarmerId) {
        setSelectedFarmerId(err.details.existingFarmerId);
        queryClient.invalidateQueries({ queryKey: ["/api/ioms/farmers"] });
        return;
      }
      throw new Error(err.error ?? "Could not save farmer to Farmer Master.");
    }
    const row = (await res.json()) as { id?: string };
    if (row.id) setSelectedFarmerId(row.id);
    queryClient.invalidateQueries({ queryKey: ["/api/ioms/farmers"] });
  }
  const singleBoundYard = scopedYards.length === 1 ? scopedYards[0]! : null;

  /** Prefill trader from licence detail / URL — fetch full licence for party display. */
  const {
    data: prefilledLicence,
    isLoading: prefilledLicenceLoading,
    isError: prefilledLicenceError,
  } = useQuery<{
    id: string;
    licenceNo?: string | null;
    firmName?: string | null;
    status?: string | null;
    yardId?: string | null;
    validTo?: string | null;
    mobile?: string | null;
    address?: string | null;
  }>({
    queryKey: ["/api/ioms/traders/licences", traderLicenceId],
    queryFn: async () => {
      const res = await fetch(`/api/ioms/traders/licences/${encodeURIComponent(traderLicenceId)}`, {
        credentials: "include",
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error((err as { error?: string }).error ?? res.statusText);
      }
      return res.json();
    },
    enabled: Boolean(traderLicenceId.trim()) && meta.requiresTraderLicence,
  });

  // After licence loads: prefer its home yard as entry location when still empty and in scope.
  useEffect(() => {
    const home = String(prefilledLicence?.yardId ?? "").trim();
    if (!home || preferredEntryYardRef.current) return;
    preferredEntryYardRef.current = home;
  }, [prefilledLicence?.yardId]);

  // Bind entry location to the user's yard scope: one yard → lock; many → choose among them.
  useEffect(() => {
    if (yardsLoading) return;
    if (scopedYards.length === 0) {
      if (entryLocationId) setEntryLocationId("");
      return;
    }
    const inScope = (id: string) => scopedYards.some((y) => y.id === id);
    const preferred = preferredEntryYardRef.current.trim();
    if (singleBoundYard) {
      if (entryLocationId !== singleBoundYard.id) setEntryLocationId(singleBoundYard.id);
      preferredEntryYardRef.current = "";
      return;
    }
    if (entryLocationId && !inScope(entryLocationId)) {
      const next = preferred && inScope(preferred) ? preferred : "";
      setEntryLocationId(next);
      preferredEntryYardRef.current = "";
      return;
    }
    if (!entryLocationId && preferred && inScope(preferred)) {
      setEntryLocationId(preferred);
      preferredEntryYardRef.current = "";
    }
  }, [yardsLoading, scopedYards, singleBoundYard, entryLocationId, prefilledLicence?.yardId]);

  const { data: commodities = [] } = useQuery<Array<{ id: string; name: string; unit?: string | null }>>({
    queryKey: ["/api/ioms/commodities"],
  });
  const commodityById = useMemo(() => new Map(commodities.map((c) => [c.id, c])), [commodities]);

  /** Direct wizard search: Case A → Active only; Case B → Expired only. */
  const licenceStatusFilter = caseType === "B" ? "Expired" : "Active";
  const showLockedTraderCard =
    traderLockedFromLicencePage && Boolean(traderLicenceId.trim());

  /** Fee payer licence used for Advance Deposit (Case D may charge the receiver). */
  const advancePayerLicenceId = useMemo(() => {
    if (meta.usesSecurityDeposit) return "";
    if (caseType === "D" && feePayer === "Receiver") return receiverTraderLicenceId.trim();
    if (meta.requiresTraderLicence) return traderLicenceId.trim();
    return "";
  }, [
    meta.usesSecurityDeposit,
    meta.requiresTraderLicence,
    caseType,
    feePayer,
    receiverTraderLicenceId,
    traderLicenceId,
  ]);

  const { data: advancePayerLicence } = useQuery<{
    id: string;
    status?: string | null;
    licenceNo?: string | null;
    firmName?: string | null;
  }>({
    queryKey: ["/api/ioms/traders/licences", advancePayerLicenceId, "advance-payer"],
    queryFn: async () => {
      const res = await fetch(`/api/ioms/traders/licences/${encodeURIComponent(advancePayerLicenceId)}`, {
        credentials: "include",
      });
      if (!res.ok) throw new Error("Failed to load trader licence");
      return res.json();
    },
    enabled: Boolean(advancePayerLicenceId) && !meta.usesSecurityDeposit,
  });

  /** Selected licence for displaying License Details & Permitted Commodities on Step 3. */
  const selectedLicenceIdForCommodities = useMemo(() => {
    if (meta.requiresTraderLicence && traderLicenceId.trim()) return traderLicenceId.trim();
    if (caseType === "D" && receiverTraderLicenceId.trim()) return receiverTraderLicenceId.trim();
    return "";
  }, [meta.requiresTraderLicence, traderLicenceId, caseType, receiverTraderLicenceId]);

  const { data: selectedLicenceDetail } = useQuery<{
    id: string;
    licenceNo?: string | null;
    firmName?: string | null;
    lmLicenseClass?: string | null;
    commodities?: string[] | null;
  }>({
    queryKey: ["/api/ioms/traders/licences", selectedLicenceIdForCommodities, "commodities-info"],
    queryFn: async () => {
      const res = await fetch(
        `/api/ioms/traders/licences/${encodeURIComponent(selectedLicenceIdForCommodities)}`,
        { credentials: "include" },
      );
      if (!res.ok) throw new Error("Failed to load trader licence");
      return res.json();
    },
    enabled: Boolean(selectedLicenceIdForCommodities),
  });

  const registeredCommodityNames = useMemo(() => {
    const raw = selectedLicenceDetail?.commodities;
    if (!Array.isArray(raw)) return [] as string[];
    return raw.map((c) => String(c ?? "").trim()).filter(Boolean);
  }, [selectedLicenceDetail?.commodities]);

  const sortedCommodities = useMemo(() => {
    if (registeredCommodityNames.length === 0) return commodities;
    const permittedSet = new Set(registeredCommodityNames.map((n) => n.toLowerCase()));
    const permitted = commodities.filter((c) => permittedSet.has(c.name.trim().toLowerCase()));
    const others = commodities.filter((c) => !permittedSet.has(c.name.trim().toLowerCase()));
    return [...permitted, ...others];
  }, [commodities, registeredCommodityNames]);
  const commodityOptions = useMemo(
    () => sortedCommodities.map((c) => ({ value: c.id, label: c.name })),
    [sortedCommodities],
  );

  const advanceLicenceValid =
    String(advancePayerLicence?.status ?? "").trim().toLowerCase() === "active";

  const { data: advanceLedger, isLoading: advanceLedgerLoading } = useQuery<{
    balance: number;
    available?: number;
  }>({
    queryKey: ["/api/ioms/market/advance-ledger", advancePayerLicenceId],
    queryFn: async () => {
      const u = new URL("/api/ioms/market/advance-ledger", window.location.origin);
      u.searchParams.set("traderLicenceId", advancePayerLicenceId);
      const res = await fetch(u.pathname + u.search, { credentials: "include" });
      if (!res.ok) {
        const { message } = await readApiErrorEnvelope(res);
        throw new Error(message || "Failed to load advance balance");
      }
      return res.json();
    },
    enabled: Boolean(advancePayerLicenceId) && advanceLicenceValid && !meta.usesSecurityDeposit,
  });

  const advanceAvailable = Number(advanceLedger?.available ?? advanceLedger?.balance ?? 0) || 0;
  const canOfferAdvanceDeposit =
    !meta.usesSecurityDeposit && Boolean(advancePayerLicenceId) && advanceLicenceValid;
  const advanceBalanceLabel = formatInrPdf(advanceAvailable, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });

  useEffect(() => {
    if (paymentMode === "AdvanceDeposit" && !canOfferAdvanceDeposit) {
      setPaymentMode("Cash");
    }
  }, [paymentMode, canOfferAdvanceDeposit]);

  const payload = useMemo(
    () =>
      buildPayload({
        caseType,
        entryLocationId,
        transactionDate,
        transactionTime,
        captureMode,
        captureLocationText,
        vehicleNumber,
        vehicleMake,
        vehicleCapacityKg,
        traderLicenceId,
        traderManualName,
        traderManualContact,
        traderManualAddress,
        receiverTraderLicenceId,
        feePayer,
        sellerType,
        farmerType,
        farmerName,
        farmerKrishiCard,
        farmerContact,
        farmerAddress,
        commoditySource,
        placeOfOrigin,
        originatingState,
        destinationState,
        fineAmount,
        adminChargesAmount,
        collectFine,
        lines,
      }),
    [
      caseType,
      entryLocationId,
      transactionDate,
      transactionTime,
      captureMode,
      captureLocationText,
      vehicleNumber,
      vehicleMake,
      vehicleCapacityKg,
      traderLicenceId,
      traderManualName,
      traderManualContact,
      traderManualAddress,
      receiverTraderLicenceId,
      feePayer,
      sellerType,
      farmerType,
      farmerName,
      farmerKrishiCard,
      farmerContact,
      farmerAddress,
      commoditySource,
      placeOfOrigin,
      originatingState,
      destinationState,
      fineAmount,
      adminChargesAmount,
      collectFine,
      lines,
    ],
  );

  const partyValidation = useMemo(() => {
    if (!entryLocationId.trim()) return "Select entry location (yard).";
    if (!transactionDate.trim()) return "Transaction date is required.";
    if (meta.requiresTraderLicence && !traderLicenceId.trim()) return "Trader licence is required.";
    if (meta.requiresManualTrader && !traderManualName.trim()) return "Trader name is required.";
    if (meta.requiresReceiverTrader && !receiverTraderLicenceId.trim()) return "Receiver trader is required.";
    if (meta.requiresFeePayer && feePayer !== "Originator" && feePayer !== "Receiver") return "Select fee payer.";
    if (meta.requiresTransitFields && (!originatingState.trim() || !destinationState.trim())) {
      return "Originating and destination state are required.";
    }
    if (meta.requiresFarmer && commoditySource === "Local") {
      const n = farmerName.trim();
      if (!n || n.toUpperCase() === "NA") return "Farmer Name is mandatory for Local (Goa) commodity source.";
    }
    if (meta.allowsFine && (caseType === "B" || caseType === "C") && !(Number(fineAmount) > 0)) {
      return "Fine amount is required.";
    }
    return null;
  }, [
    entryLocationId,
    transactionDate,
    meta,
    traderLicenceId,
    traderManualName,
    receiverTraderLicenceId,
    feePayer,
    originatingState,
    destinationState,
    commoditySource,
    farmerName,
    fineAmount,
    caseType,
  ]);

  const commoditiesValidation = useMemo(() => {
    if (payload.commodities.length === 0) return "Add at least one commodity line.";
    for (const l of payload.commodities) {
      if (!Number.isFinite(l.ratePerUnit) || l.ratePerUnit < 0) return "Rate per unit must be valid.";
    }
    return null;
  }, [payload.commodities]);

  const calculateMutation = useMutation({
    mutationFn: async (body: MarketTransactionWizardInput) => {
      const res = await fetch("/api/ioms/market/transaction-wizard/calculate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify(body),
      });
      if (!res.ok) {
        const { message } = await readApiErrorEnvelope(res);
        throw new Error(message);
      }
      return res.json() as Promise<MarketTransactionCalculation>;
    },
    onSuccess: (data) => setCalculation(data),
    onError: (e: Error) => toast({ title: "Calculation failed", description: e.message, variant: "destructive" }),
  });

  const payloadKey = useMemo(() => JSON.stringify(payload), [payload]);

  useEffect(() => {
    if (step !== "payment" && step !== "commodities") return;
    if (!entryLocationId.trim() || payload.commodities.length === 0) return;
    if (partyValidation) return;
    if (step === "commodities" && commoditiesValidation) return;

    const timer = window.setTimeout(() => {
      calculateMutation.mutate(payload);
    }, 400);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- debounce on payloadKey only
  }, [step, entryLocationId, payloadKey, partyValidation, commoditiesValidation]);

  const finalizeMutation = useMutation({
    mutationFn: async () => {
      if (partyValidation) throw new Error(partyValidation);
      if (commoditiesValidation) throw new Error(commoditiesValidation);
      if (
        paymentMode === "Cheque" &&
        (!chequeNo.trim() || !bankName.trim() || !branchName.trim() || !chequeDate.trim())
      ) {
        throw new Error("Cheque number, bank name, branch name, and cheque date are required.");
      }
      if (paymentMode === "Online" && !utrNo.trim()) {
        throw new Error("UTR / reference is required for online payment.");
      }
      if (paymentMode === "AdvanceDeposit") {
        if (!canOfferAdvanceDeposit) {
          throw new Error("Advance deposit is only available for traders with a valid (Active) licence.");
        }
        if (!calculation) {
          throw new Error("Could not determine totals. Go back and review commodity lines.");
        }
        if (advanceAvailable < Number(calculation.totalPayable) - 0.01) {
          throw new Error(
            `Insufficient Individual Deposit (Market Fee) balance (${advanceBalanceLabel}). Available must cover ${formatInr(calculation.totalPayable)}.`,
          );
        }
      }
      if (!calculation) {
        throw new Error("Could not determine totals. Go back and review commodity lines.");
      }

      const paymentDetail: Record<string, string> = {};
      if (paymentMode === "Cheque") {
        paymentDetail.chequeNo = chequeNo.trim();
        paymentDetail.bankName = formatBankWithBranch(bankName, branchName);
        paymentDetail.branchName = branchName.trim();
        paymentDetail.chequeDate = chequeDate.trim();
      }
      if (paymentMode === "Online") paymentDetail.utrNo = utrNo;

      const res = await fetch("/api/ioms/market/transaction-wizard/submit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          ...payload,
          paymentMode,
          paymentDetail: Object.keys(paymentDetail).length ? paymentDetail : undefined,
          paidAmount: calculation.totalPayable,
        }),
      });
      if (!res.ok) {
        const { message } = await readApiErrorEnvelope(res);
        throw new Error(message);
      }
      return res.json() as Promise<{
        id: string;
        transactionNo: string;
        receiptId: string;
        receiptNo: string;
        calculation: MarketTransactionCalculation;
      }>;
    },
    onSuccess: (data) => {
      setTransactionNo(data.transactionNo);
      setCalculation(data.calculation);
      setReceiptResult({ receiptId: data.receiptId, receiptNo: data.receiptNo });
      queryClient.invalidateQueries({ queryKey: ["/api/ioms/market/transaction-wizard"] });
      toast({ title: "Transaction submitted", description: `Recorded with receipt ${data.receiptNo}` });
      if (data.receiptId) {
        openIomsReceiptPdfInBrowser(data.receiptId);
      }
    },
    onError: (e: Error) => toast({ title: "Submit failed", description: e.message, variant: "destructive" }),
  });

  const stepIndex = STEPS.findIndex((s) => s.id === step);

  function updateLine(key: string, patch: Partial<CommodityLineDraft>) {
    setLines((prev) => prev.map((l) => (l.key === key ? { ...l, ...patch } : l)));
  }

  function onCommodityPick(key: string, commodityId: string) {
    const c = commodityById.get(commodityId);
    const unit = c?.unit != null && String(c.unit).trim() !== "" ? String(c.unit).trim() : "Kg";
    updateLine(key, { commodityId, unit });
  }

  if (!canCreate) {
    return (
      <AppShell breadcrumbs={[{ label: "Market (M-04)", href: "/market/transactions" }, { label: "New transaction" }]}>
        <Card>
          <CardContent className="p-6 text-muted-foreground">
            You need M-04 Create permission to use the transaction wizard.
          </CardContent>
        </Card>
      </AppShell>
    );
  }

  if (receiptResult) {
    return (
      <AppShell breadcrumbs={[{ label: "Market (M-04)", href: "/market/transactions" }, { label: "New transaction" }]}>
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-green-700">
              <CheckCircle2 className="h-5 w-5" />
              Transaction complete
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            {transactionNo && <p className="font-mono text-sm">Transaction: {transactionNo}</p>}
            <p className="font-mono text-sm">Receipt: {receiptResult.receiptNo}</p>
            <p className="text-sm text-muted-foreground">Total paid: {formatInr(calculation?.totalPayable ?? 0)}</p>
            <p className="text-sm text-muted-foreground">
              Payment recorded and transaction finalized. Download the receipt PDF below.
            </p>
            <div className="flex flex-wrap gap-2 pt-2">
              <Button type="button" onClick={() => void downloadIssuedReceipt()} disabled={receiptDownloading}>
                {receiptDownloading ? (
                  <Loader2 className="h-4 w-4 mr-1 animate-spin" />
                ) : (
                  <Download className="h-4 w-4 mr-1" />
                )}
                {receiptDownloading ? "Downloading…" : "Download receipt"}
              </Button>
              <Button asChild variant="outline">
                <Link href={`/receipts/ioms?receiptNo=${encodeURIComponent(receiptResult.receiptNo)}`}>
                  View in receipts
                </Link>
              </Button>
              <Button asChild variant="outline">
                <Link href="/market/transactions">Back to transactions</Link>
              </Button>
            </div>
          </CardContent>
        </Card>
      </AppShell>
    );
  }

  return (
    <AppShell breadcrumbs={[{ label: "Market (M-04)", href: "/market/transactions" }, { label: "New transaction" }]}>
      <div className="mb-4 flex items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold">Market transaction wizard</h1>
          <p className="text-sm text-muted-foreground">
            Cases A–G — submit once at the counter; no verification or approval step.
          </p>
        </div>
        <Button variant="outline" size="sm" asChild>
          <Link href="/market/transactions">
            <ArrowLeft className="h-4 w-4 mr-1" />
            Cancel
          </Link>
        </Button>
      </div>

      <div className="mb-6 flex flex-wrap gap-2">
        {STEPS.map((s, i) => (
          <Badge key={s.id} variant={s.id === step ? "default" : i < stepIndex ? "secondary" : "outline"}>
            {i + 1}. {s.label}
          </Badge>
        ))}
      </div>

      {step === "case" && (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {CASE_IDS.map((id) => {
            const c = MARKET_TRANSACTION_CASES[id];
            const selected = caseType === id;
            return (
              <Card
                key={id}
                className={`cursor-pointer transition-colors ${selected ? "border-primary ring-1 ring-primary" : "hover:border-muted-foreground/40"}`}
                onClick={() => {
                  // Case B lists Expired licences, the others Active: a pick from one is invalid in the other.
                  if ((id === "B") !== (caseType === "B")) {
                    if (!traderLockedFromLicencePage) setTraderLicenceId("");
                    setReceiverTraderLicenceId("");
                  }
                  setCaseType(id);
                }}
              >
                <CardHeader className="pb-2">
                  <CardTitle className="text-base flex items-center gap-2">
                    <span className="font-mono text-primary">{id}</span>
                    {c.title}
                  </CardTitle>
                </CardHeader>
                <CardContent className="text-sm text-muted-foreground space-y-1">
                  <p>{c.subtitle}</p>
                  <p className="text-xs font-medium text-foreground">Receipt: {c.receiptSummary}</p>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      {step === "party" && (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <User className="h-5 w-5" />
              Party &amp; entry — Case {caseType}: {meta.title}
            </CardTitle>
          </CardHeader>
          <CardContent className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1 sm:col-span-2">
              <Label>Entry location (yard)</Label>
              {yardsLoading ? (
                <p className="text-sm text-muted-foreground">Loading your locations…</p>
              ) : scopedYards.length === 0 ? (
                <p className="text-sm text-destructive">
                  No yard is assigned to your login. Ask an admin to map you to a location.
                </p>
              ) : singleBoundYard ? (
                <>
                  <Input
                    readOnly
                    value={`${singleBoundYard.name} (${singleBoundYard.code})`}
                    className="bg-muted"
                  />
                  <p className="text-xs text-muted-foreground">
                    Fixed to your assigned yard.
                  </p>
                </>
              ) : (
                <>
                  <Select
                    value={entryLocationId || undefined}
                    onValueChange={(v) => {
                      setEntryLocationId(v);
                      // Keep trader when opened from licence → Transaction (read-only link).
                      if (!traderLockedFromLicencePage) setTraderLicenceId("");
                      setReceiverTraderLicenceId("");
                    }}
                  >
                    <SelectTrigger>
                      <SelectValue placeholder="Select your yard" />
                    </SelectTrigger>
                    <SelectContent>
                      {scopedYards.map((y) => (
                        <SelectItem key={y.id} value={y.id}>
                          {y.name} ({y.code})
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <p className="text-xs text-muted-foreground">
                    Showing the {scopedYards.length} locations assigned to you.
                  </p>
                </>
              )}
            </div>
            <div className="space-y-1">
              <Label>Transaction date</Label>
              <Input type="date" value={transactionDate} onChange={(e) => setTransactionDate(e.target.value)} />
              <p className="text-xs text-muted-foreground">Defaults to today; change if needed.</p>
            </div>
            <div className="space-y-1">
              <Label>Time</Label>
              <Input type="time" value={transactionTime} onChange={(e) => setTransactionTime(e.target.value)} />
              <p className="text-xs text-muted-foreground">Defaults to current time; change if needed.</p>
            </div>

            {caseType === "G" && (
              <>
                <div className="space-y-1">
                  <Label>Capture mode</Label>
                  <Select value={captureMode} onValueChange={setCaptureMode}>
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="FlyingSquad">Flying squad</SelectItem>
                      <SelectItem value="YardInspection">Yard inspection</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1">
                  <Label>Capture location</Label>
                  <Input value={captureLocationText} onChange={(e) => setCaptureLocationText(e.target.value)} />
                </div>
              </>
            )}

            <div className="space-y-1 sm:col-span-2 border-t pt-4">
              <Label className="flex items-center gap-1"><Truck className="h-4 w-4" /> Vehicle</Label>
            </div>
            <div className="space-y-1">
              <Label>Vehicle number</Label>
              <Input value={vehicleNumber} onChange={(e) => setVehicleNumber(e.target.value)} />
            </div>
            <div className="space-y-1 sm:col-span-2">
              <Label>Vehicle Category (Make/Model)</Label>
              <LocalSearchSelect
                value={vehicleMake}
                onValueChange={(v) => {
                  setVehicleMake(v);
                  const cat = vehicleCategories.find((c) => c.name === v);
                  if (cat?.capacityKg != null && Number.isFinite(Number(cat.capacityKg))) {
                    setVehicleCapacityKg(String(cat.capacityKg));
                  } else {
                    setVehicleCapacityKg("");
                  }
                }}
                options={vehicleCategoryOptions}
                placeholder="Search make / model…"
                searchPlaceholder="Type to search vehicle category…"
                emptyMessage="No matching vehicle category."
                allowClear
              />
              {vehicleCategories.length === 0 ? (
                <p className="text-xs text-muted-foreground">
                  No active categories. Add them under Fleet → Vehicle categories.
                </p>
              ) : null}
            </div>

            {meta.requiresTraderLicence && (
              <div className="space-y-1 sm:col-span-2 border-t pt-4">
                <Label>Trader licence {caseType === "B" ? "(expired only)" : "(active only)"}</Label>
                {showLockedTraderCard ? (
                  <>
                    {prefilledLicenceLoading ? (
                      <p className="text-sm text-muted-foreground">Loading licence details…</p>
                    ) : null}
                    {prefilledLicenceError ? (
                      <p className="text-sm text-destructive">
                        Could not load this licence. Return to the trader page and open Transaction again.
                      </p>
                    ) : null}
                    {prefilledLicence ? (
                      <div className="rounded-md border bg-muted/40 p-3 space-y-1 text-sm">
                        <p className="font-medium">
                          {prefilledLicence.licenceNo?.trim() || prefilledLicence.id}
                          {prefilledLicence.firmName ? ` — ${prefilledLicence.firmName}` : ""}
                        </p>
                        <p className="text-muted-foreground">
                          Status: {prefilledLicence.status ?? "—"}
                          {prefilledLicence.validTo
                            ? ` · Valid to ${String(prefilledLicence.validTo).slice(0, 10)}`
                            : ""}
                          {prefilledLicence.mobile ? ` · ${prefilledLicence.mobile}` : ""}
                        </p>
                        {prefilledLicence.address ? (
                          <p className="text-muted-foreground text-xs">{prefilledLicence.address}</p>
                        ) : null}
                        <p className="text-xs text-muted-foreground">
                          Read-only — opened from the trader licence Transaction button. Trader cannot be changed here.
                        </p>
                      </div>
                    ) : !prefilledLicenceLoading && !prefilledLicenceError ? (
                      <Input
                        readOnly
                        className="bg-muted"
                        value={traderLicenceId}
                      />
                    ) : null}
                  </>
                ) : (
                  <>
                    <TraderLicenceSearchSelect
                      allYards
                      searchBy="licenceNoOrName"
                      status={licenceStatusFilter}
                      value={traderLicenceId}
                      onValueChange={setTraderLicenceId}
                      placeholder="Search by trader name or license number…"
                      searchPlaceholder={
                        caseType === "B"
                          ? "Type trader name or license number (Expired only)…"
                          : "Type trader name or license number (Active only)…"
                      }
                    />
                    <p className="text-xs text-muted-foreground">
                      {caseType === "B"
                        ? "Only Expired licences are listed. Entry location is required before continuing."
                        : "Only Active licences are listed. Entry location is required before continuing."}
                    </p>
                  </>
                )}
              </div>
            )}

            {caseType === "E" && (
              <div className="space-y-1 sm:col-span-2 border-t pt-4">
                <Label htmlFor="transit-trader-name">Trader Name *</Label>
                <Input
                  id="transit-trader-name"
                  value={traderManualName}
                  onChange={(e) => setTraderManualName(e.target.value)}
                  placeholder="Enter trader name"
                />
                <p className="text-xs text-muted-foreground">Printed on the receipt.</p>
              </div>
            )}

            {caseType === "C" && (
              <>
                <div className="space-y-1 sm:col-span-2 border-t pt-4"><Label>Unregistered trader</Label></div>
                <div className="space-y-1"><Label>Name</Label><Input value={traderManualName} onChange={(e) => setTraderManualName(e.target.value)} /></div>
                <div className="space-y-1"><Label>Contact</Label><Input value={traderManualContact} onChange={(e) => setTraderManualContact(e.target.value)} /></div>
                <div className="space-y-1 sm:col-span-2"><Label>Address</Label><Textarea value={traderManualAddress} onChange={(e) => setTraderManualAddress(e.target.value)} rows={2} /></div>
              </>
            )}

            {meta.requiresReceiverTrader && (
              <>
                <div className="space-y-1 sm:col-span-2 border-t pt-4"><Label>Receiver trader (within Goa)</Label></div>
                <div className="space-y-1 sm:col-span-2">
                  <TraderLicenceSearchSelect
                    allYards
                    searchBy="licenceNoOrName"
                    status={licenceStatusFilter}
                    excludeId={traderLicenceId || undefined}
                    value={receiverTraderLicenceId}
                    onValueChange={setReceiverTraderLicenceId}
                    placeholder="Search receiver by trader name or license number…"
                    searchPlaceholder="Type trader name or license number…"
                  />
                </div>
                <div className="space-y-1 sm:col-span-2">
                  <Label>Market fee paid by</Label>
                  <Select value={feePayer} onValueChange={setFeePayer}>
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="Originator">Originator trader</SelectItem>
                      <SelectItem value="Receiver">Receiver trader</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </>
            )}

            {meta.requiresFarmer && (
              <>
                <div className="space-y-1 sm:col-span-2 border-t pt-4"><Label>Seller / source</Label></div>
                <div className="space-y-2 sm:col-span-2">
                  <Label>Seller type</Label>
                  <RadioGroup
                    value={sellerType}
                    onValueChange={setSellerType}
                    className="flex flex-wrap gap-4"
                  >
                    <div className="flex items-center gap-2">
                      <RadioGroupItem value="Farmer" id="seller-farmer" />
                      <Label htmlFor="seller-farmer" className="font-normal cursor-pointer">Farmer</Label>
                    </div>
                    <div className="flex items-center gap-2">
                      <RadioGroupItem value="Trader" id="seller-trader" />
                      <Label htmlFor="seller-trader" className="font-normal cursor-pointer">Trader</Label>
                    </div>
                  </RadioGroup>
                </div>
                <div className="space-y-2 sm:col-span-2">
                  <Label>Commodity source</Label>
                  <RadioGroup
                    value={commoditySource}
                    onValueChange={setCommoditySource}
                    className="flex flex-wrap gap-4"
                  >
                    <div className="flex items-center gap-2">
                      <RadioGroupItem value="Local" id="source-local" />
                      <Label htmlFor="source-local" className="font-normal cursor-pointer">Local (Goa)</Label>
                    </div>
                    <div className="flex items-center gap-2">
                      <RadioGroupItem value="OutsideState" id="source-outside" />
                      <Label htmlFor="source-outside" className="font-normal cursor-pointer">Outside State</Label>
                    </div>
                  </RadioGroup>
                </div>
                <div className="space-y-1">
                  <Label>Farmer type</Label>
                  <Input
                    readOnly
                    className="bg-muted/40"
                    value={farmerType === "Local" ? "Local Farmer" : "Outside State Farmer"}
                  />
                  <p className="text-xs text-muted-foreground">Set automatically from Commodity source (read-only).</p>
                </div>
                <div className="space-y-1">
                  <Label>
                    Farmer name{commoditySource === "Local" ? " *" : ""}
                  </Label>
                  {commoditySource === "Local" ? (
                    <LocalSearchSelect
                      value={selectedFarmerId || farmerName}
                      onValueChange={(v) => {
                        const fromMaster = farmers.find((f) => f.id === v);
                        if (fromMaster) {
                          applyFarmerFromMaster(fromMaster.id);
                          return;
                        }
                        setSelectedFarmerId("");
                        setFarmerName(v);
                      }}
                      options={farmerOptions}
                      placeholder="Search farmer or type a new name…"
                      searchPlaceholder="Type farmer name…"
                      emptyMessage="No farmer found — use typed name to add."
                      allowCustom
                      customLabel={(q) => `Add new farmer “${q}”`}
                      allowClear
                    />
                  ) : (
                    <Input value={farmerName} onChange={(e) => setFarmerName(e.target.value)} />
                  )}
                </div>
                <div className="space-y-1">
                  <Label>Krishi Card No.</Label>
                  <Input value={farmerKrishiCard} onChange={(e) => setFarmerKrishiCard(e.target.value)} />
                </div>
                <div className="space-y-1">
                  <Label>Contact No.</Label>
                  <Input value={farmerContact} onChange={(e) => setFarmerContact(e.target.value)} />
                </div>
                <div className="space-y-1 sm:col-span-2">
                  <Label>Address</Label>
                  <Textarea value={farmerAddress} onChange={(e) => setFarmerAddress(e.target.value)} rows={2} />
                </div>
                <div className="space-y-1 sm:col-span-2">
                  <Label>Place of origin</Label>
                  <Input
                    value={placeOfOrigin}
                    onChange={(e) => setPlaceOfOrigin(e.target.value)}
                    placeholder="Enter place of origin"
                  />
                </div>
              </>
            )}

            {meta.requiresTransitFields && (
              <>
                <div className="space-y-1 sm:col-span-2 border-t pt-4">
                  <Label>Transit (Case E)</Label>
                </div>
                <div className="space-y-1">
                  <Label>Originating state</Label>
                  <Input value={originatingState} onChange={(e) => setOriginatingState(e.target.value)} />
                </div>
                <div className="space-y-1">
                  <Label>Destination state</Label>
                  <Input value={destinationState} onChange={(e) => setDestinationState(e.target.value)} />
                </div>
                <p className="text-xs text-muted-foreground sm:col-span-2 rounded-md border bg-muted/40 p-3">
                  <span className="font-medium text-foreground">Security Deposit (Market Fee)</span> and{" "}
                  <span className="font-medium text-foreground">Administrative Charges</span> are calculated on the
                  Commodities step from commodity market fee (capped at ₹{caseECfg.sdCeiling.toLocaleString("en-IN")},
                  rounded up) plus configured admin charges (₹{caseECfg.adminCharges.toLocaleString("en-IN")}). Refund
                  of the Security Deposit is available within {caseECfg.validityLabel} at the exit Check Post.
                </p>
              </>
            )}

            {meta.allowsFine && caseType !== "E" && (
              <div className="space-y-2 sm:col-span-2 border-t pt-4">
                <div className="flex items-center gap-2">
                  <Checkbox id="collectFine" checked={collectFine} onCheckedChange={(v) => setCollectFine(Boolean(v))} disabled={caseType === "B" || caseType === "C"} />
                  <Label htmlFor="collectFine">Collect fine</Label>
                </div>
                {collectFine && (
                  <div className="space-y-1 max-w-xs">
                    <Label>Fine amount (₹)</Label>
                    <Input type="number" value={fineAmount} onChange={(e) => setFineAmount(e.target.value)} />
                  </div>
                )}
              </div>
            )}

            {partyValidation && <p className="text-sm text-destructive sm:col-span-2">{partyValidation}</p>}
          </CardContent>
        </Card>
      )}

      {step === "commodities" && (
        <div className="space-y-4">
          {selectedLicenceDetail && (
            <div className="rounded-md border border-primary/25 bg-primary/5 p-4 text-sm space-y-2">
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-semibold text-foreground">License No.:</span>
                  <span className="font-mono font-medium">
                    {selectedLicenceDetail.licenceNo?.trim() || selectedLicenceDetail.id}
                  </span>
                  {selectedLicenceDetail.lmLicenseClass?.trim() ? (
                    <Badge variant="default" className="text-xs">
                      {selectedLicenceDetail.lmLicenseClass.trim()}
                    </Badge>
                  ) : null}
                </div>
                <div>
                  <span className="font-semibold text-foreground">Name:</span>{" "}
                  <span>{selectedLicenceDetail.firmName?.trim() || "—"}</span>
                </div>
                <div>
                  <span className="font-semibold text-foreground">Commodities Permitted / Registered:</span>{" "}
                  <span>
                    {registeredCommodityNames.length > 0
                      ? registeredCommodityNames.join(", ")
                      : "No registered commodities found"}
                  </span>
                </div>
              </div>
              <div className="pt-1 border-t border-primary/15 text-xs text-primary/90 leading-relaxed">
                <p className="font-semibold">IMPORTANT NOTE:</p>
                <p>
                  If the trader is trading in any commodities that are not included in the displayed
                  registered/permitted commodity list, the details of such commodities must be communicated to
                  the Inspection Section for verification and necessary updates.
                </p>
              </div>
            </div>
          )}

          <Card>
            <CardHeader className="flex flex-row items-center justify-between gap-3 flex-wrap">
              <CardTitle className="flex items-center gap-2">
                <Package className="h-5 w-5" />
                Commodities
              </CardTitle>
              <Button
                type="button"
                size="sm"
                className="bg-[#0D6EFD] hover:bg-[#0b5ed7] text-white"
                onClick={() => setLines((p) => [...p, emptyLine()])}
              >
                <Plus className="h-4 w-4 mr-1" />
                Add line
              </Button>
            </CardHeader>
            <CardContent className="space-y-4">
              {lines.map((line, idx) => (
                <div key={line.key} className="grid gap-3 sm:grid-cols-6 border rounded-md p-3">
                  <div className="space-y-1 sm:col-span-2">
                    <Label>Commodity {idx + 1}</Label>
                    <LocalSearchSelect
                      wordMatch
                      value={line.commodityId}
                      onValueChange={(v) => onCommodityPick(line.key, v)}
                      options={commodityOptions}
                      placeholder="Search commodity…"
                      searchPlaceholder="Type commodity name…"
                      emptyMessage="No matching commodity."
                    />
                  </div>
                <div className="space-y-1">
                  <Label>Qty</Label>
                  <Input type="number" value={line.quantity} onChange={(e) => updateLine(line.key, { quantity: e.target.value })} />
                </div>
                <div className="space-y-1">
                  <Label>Unit</Label>
                  <Input value={line.unit} readOnly className="bg-muted" />
                </div>
                <div className="space-y-1">
                  <Label>Rate/unit (₹)</Label>
                  <Input type="number" value={line.ratePerUnit} onChange={(e) => updateLine(line.key, { ratePerUnit: e.target.value })} />
                </div>
                <div className="flex items-end">
                  {lines.length > 1 && (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      className="border-[#DC3545] text-[#DC3545] hover:bg-[#DC3545]/10 hover:text-[#DC3545]"
                      onClick={() => setLines((p) => p.filter((l) => l.key !== line.key))}
                    >
                      <Trash2 className="h-4 w-4 mr-1" />
                      Remove
                    </Button>
                  )}
                </div>
              </div>
            ))}
            {commoditiesValidation && <p className="text-sm text-destructive">{commoditiesValidation}</p>}
            {calculation && (
              <div className="rounded-md bg-muted p-3 text-sm space-y-1">
                <p>Commodity value: {formatInr(calculation.totalCommodityValue)}</p>
                {!meta.usesSecurityDeposit && <p>Market fee: {formatInr(calculation.totalMarketFee)}</p>}
                {calculation.fineAmount > 0 && <p>Fine: {formatInr(calculation.fineAmount)}</p>}
                {meta.usesSecurityDeposit && (
                  <>
                    <p>
                      Security Deposit (Market Fee): {formatInr(calculation.securityDepositAmount)}
                      <span className="text-muted-foreground">
                        {" "}
                        (min of market fee {formatInr(calculation.totalMarketFee)} and ceiling ₹
                        {caseECfg.sdCeiling.toLocaleString("en-IN")}, rounded up)
                      </span>
                    </p>
                    <p>Administrative Charges: {formatInr(calculation.adminChargesAmount)}</p>
                  </>
                )}
                <p className="font-semibold">Total payable: {formatInr(calculation.totalPayable)}</p>
              </div>
            )}
            {meta.usesSecurityDeposit && !calculation && calculateMutation.isPending ? (
              <p className="text-sm text-muted-foreground flex items-center gap-2">
                <Loader2 className="h-4 w-4 animate-spin" />
                Calculating Security Deposit and Administrative Charges…
              </p>
            ) : null}
          </CardContent>
        </Card>
        </div>
      )}

      {step === "payment" && (
        <div className="space-y-4">
          {selectedLicenceDetail && (
            <div className="rounded-md border border-primary/25 bg-primary/5 p-4 text-sm space-y-2">
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-semibold text-foreground">License No.:</span>
                  <span className="font-mono font-medium">
                    {selectedLicenceDetail.licenceNo?.trim() || selectedLicenceDetail.id}
                  </span>
                  {selectedLicenceDetail.lmLicenseClass?.trim() ? (
                    <Badge variant="default" className="text-xs">
                      {selectedLicenceDetail.lmLicenseClass.trim()}
                    </Badge>
                  ) : null}
                </div>
                <div>
                  <span className="font-semibold text-foreground">Name:</span>{" "}
                  <span>{selectedLicenceDetail.firmName?.trim() || "—"}</span>
                </div>
                <div>
                  <span className="font-semibold text-foreground">Commodities Permitted / Registered:</span>{" "}
                  <span>
                    {registeredCommodityNames.length > 0
                      ? registeredCommodityNames.join(", ")
                      : "No registered commodities found"}
                  </span>
                </div>
              </div>
              <div className="pt-1 border-t border-primary/15 text-xs text-primary/90 leading-relaxed">
                <p className="font-semibold">IMPORTANT NOTE:</p>
                <p>
                  If the trader is trading in any commodities that are not included in the displayed
                  registered/permitted commodity list, the details of such commodities must be communicated to
                  the Inspection Section for verification and necessary updates.
                </p>
              </div>
            </div>
          )}
          <div className="grid gap-4 lg:grid-cols-2">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Receipt className="h-5 w-5" />
                Receipt preview
              </CardTitle>
            </CardHeader>
            <CardContent className="text-sm space-y-3">
              {meta.usesSecurityDeposit ? (
                <>
                  <div>
                    <p className="font-semibold text-base">Transit through Goa via Check Post</p>
                    <p className="text-muted-foreground text-xs mt-0.5">Case E — {meta.title}</p>
                  </div>
                  <p>
                    <span className="text-muted-foreground">Trader Name:</span>{" "}
                    <span className="font-medium">{traderManualName.trim()}</span>
                  </p>
                  {vehicleNumber.trim() ? (
                    <p>
                      <span className="text-muted-foreground">Vehicle No:</span>{" "}
                      <span className="font-mono font-medium">{vehicleNumber.trim()}</span>
                    </p>
                  ) : null}
                  <div className="space-y-1">
                    <p className="text-muted-foreground">Revenue head</p>
                    <p className="font-medium">{CASE_E_SD_ACCOUNTING_HEAD}</p>
                  </div>
                  <div className="space-y-1">
                    <p className="text-muted-foreground">Commodity details</p>
                    <ul className="space-y-1">
                      {(calculation?.lines ?? []).map((l, i) => {
                        const name = commodityById.get(l.commodityId)?.name ?? l.commodityId;
                        return (
                          <li key={i}>
                            {name}: {l.quantity} {l.unit} @ {formatInr(l.ratePerUnit)} → fee{" "}
                            {formatInr(l.marketFeeAmount)}
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                  <div className="rounded-md border p-3 space-y-1">
                    <div className="flex justify-between gap-4">
                      <span>Security Deposit (Market Fee) Payable</span>
                      <span className="tabular-nums font-medium">
                        {formatInr(calculation?.securityDepositAmount ?? 0)}
                      </span>
                    </div>
                    <div className="flex justify-between gap-4">
                      <span>Administrative Charges</span>
                      <span className="tabular-nums font-medium">
                        {formatInr(calculation?.adminChargesAmount ?? 0)}
                      </span>
                    </div>
                    <div className="flex justify-between gap-4 border-t pt-2 font-semibold">
                      <span>Total Payable</span>
                      <span className="tabular-nums">{formatInr(calculation?.totalPayable ?? 0)}</span>
                    </div>
                  </div>
                  <p className="text-xs text-muted-foreground">
                    Security Deposit is refundable within {caseECfg.validityLabel} at the exit Check Post.
                    Administrative Charges are non-refundable.
                  </p>
                </>
              ) : (
                <>
                  <p>
                    <span className="text-muted-foreground">Case:</span> {caseType} — {meta.title}
                  </p>
                  <p>
                    <span className="text-muted-foreground">Revenue head:</span>{" "}
                    {calculation?.receiptRevenueHead ?? meta.receiptSummary}
                  </p>
                  {calculation?.lines.map((l, i) => {
                    const name = commodityById.get(l.commodityId)?.name ?? l.commodityId;
                    return (
                      <p key={i}>
                        {name}: {l.quantity} {l.unit} @ {formatInr(l.ratePerUnit)} → fee{" "}
                        {formatInr(l.marketFeeAmount)}
                      </p>
                    );
                  })}
                  {calculation && calculation.fineAmount > 0 ? (
                    <p>Fine: {formatInr(calculation.fineAmount)}</p>
                  ) : null}
                  <div className="border-t pt-2 font-semibold">
                    Total payable: {formatInr(calculation?.totalPayable ?? 0)}
                  </div>
                </>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Receipt className="h-5 w-5" />
                Payment
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="space-y-1">
                <Label>Payment mode</Label>
                <Select value={paymentMode} onValueChange={setPaymentMode}>
                  <SelectTrigger>
                    <SelectValue>
                      {paymentMode === "AdvanceDeposit" ? (
                        <span className="truncate">
                          Advance deposit{" "}
                          <span className="font-semibold text-red-600">Individual Deposit (Market Fee)</span>{" "}
                          <span className="font-semibold text-emerald-600">[ {advanceBalanceLabel} ]</span>
                        </span>
                      ) : paymentMode === "Online" ? (
                        "Online (UTR)"
                      ) : (
                        paymentMode
                      )}
                    </SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="Cash">Cash</SelectItem>
                    <SelectItem value="Cheque">Cheque</SelectItem>
                    <SelectItem value="Online">Online (UTR)</SelectItem>
                    {canOfferAdvanceDeposit ? (
                      <SelectItem value="AdvanceDeposit">
                        <span>
                          Advance deposit{" "}
                          <span className="font-semibold text-red-600">Individual Deposit (Market Fee)</span>{" "}
                          <span className="font-semibold text-emerald-600">
                            [ {advanceLedgerLoading ? "…" : advanceBalanceLabel} ]
                          </span>
                        </span>
                      </SelectItem>
                    ) : null}
                  </SelectContent>
                </Select>
                {!meta.usesSecurityDeposit && advancePayerLicenceId && !advanceLicenceValid ? (
                  <p className="text-xs text-muted-foreground">
                    Advance deposit is available only for traders with a valid (Active) licence.
                  </p>
                ) : null}
                {!meta.usesSecurityDeposit && !advancePayerLicenceId ? (
                  <p className="text-xs text-muted-foreground">
                    Select a trader with a valid licence to pay from Individual Deposit (Market Fee).
                  </p>
                ) : null}
              </div>
              {paymentMode === "Cheque" && (
                <>
                  <div className="space-y-1">
                    <Label>
                      Cheque no. <span className="text-destructive">*</span>
                    </Label>
                    <Input
                      value={chequeNo}
                      onChange={(e) => setChequeNo(e.target.value)}
                      placeholder="Enter cheque number"
                    />
                  </div>
                  <div className="space-y-1">
                    <Label>
                      Bank Name <span className="text-destructive">*</span>
                    </Label>
                    <BankSelect value={bankName} onChange={setBankName} />
                  </div>
                  <div className="space-y-1">
                    <Label>
                      Branch Name <span className="text-destructive">*</span>
                    </Label>
                    <Input
                      value={branchName}
                      onChange={(e) => setBranchName(e.target.value)}
                      placeholder="Enter branch name"
                    />
                  </div>
                  <div className="space-y-1">
                    <Label>
                      Cheque date <span className="text-destructive">*</span>
                    </Label>
                    <Input type="date" value={chequeDate} onChange={(e) => setChequeDate(e.target.value)} />
                  </div>
                </>
              )}
              {paymentMode === "Online" && (
                <div className="space-y-1"><Label>UTR / reference</Label><Input value={utrNo} onChange={(e) => setUtrNo(e.target.value)} /></div>
              )}
              {paymentMode === "AdvanceDeposit" && (
                <div className="rounded-md border border-emerald-200 bg-emerald-50/60 dark:bg-emerald-950/20 p-3 text-sm space-y-1">
                  <p>
                    Paying from{" "}
                    <span className="font-semibold text-red-600">Individual Deposit (Market Fee)</span>
                    {advancePayerLicence?.licenceNo ? (
                      <span className="text-muted-foreground">
                        {" "}
                        · Licence {advancePayerLicence.licenceNo}
                      </span>
                    ) : null}
                  </p>
                  <div className="flex justify-between gap-4">
                    <span className="text-muted-foreground">Available balance</span>
                    <span className="font-semibold tabular-nums text-emerald-700 dark:text-emerald-400">
                      {advanceLedgerLoading ? "…" : advanceBalanceLabel}
                    </span>
                  </div>
                  {calculation && advanceAvailable < Number(calculation.totalPayable) - 0.01 ? (
                    <p className="text-xs text-destructive">
                      Insufficient balance for this transaction ({formatInr(calculation.totalPayable)} due).
                    </p>
                  ) : (
                    <p className="text-xs text-muted-foreground">
                      On submit, {formatInr(calculation?.totalPayable ?? 0)} will be adjusted against this deposit.
                    </p>
                  )}
                </div>
              )}
              <div className="rounded-md border bg-muted/30 p-3 text-sm space-y-1">
                <div className="flex justify-between gap-4">
                  <span className="text-muted-foreground">Paid amount</span>
                  <span className="font-medium tabular-nums">{formatInr(calculation?.totalPayable ?? 0)}</span>
                </div>
                <p className="text-xs text-muted-foreground">Auto-filled from calculated total payable.</p>
              </div>
              {transactionNo && <p className="text-sm font-mono text-muted-foreground">Txn: {transactionNo}</p>}
              <Button
                className="w-full bg-[#0D6EFD] hover:bg-[#0b5ed7]"
                disabled={
                  finalizeMutation.isPending ||
                  !calculation ||
                  (paymentMode === "AdvanceDeposit" &&
                    (advanceLedgerLoading ||
                      advanceAvailable < Number(calculation?.totalPayable ?? 0) - 0.01))
                }
                onClick={() => finalizeMutation.mutate()}
              >
                {finalizeMutation.isPending
                  ? "Submitting…"
                  : `Submit & issue receipt ${formatInr(calculation?.totalPayable ?? 0)}`}
              </Button>
            </CardContent>
          </Card>
          </div>
        </div>
      )}

      <div className={`mt-6 flex ${step === "case" ? "justify-end" : "justify-between"}`}>
        {step !== "case" ? (
          <Button
            variant="outline"
            onClick={() => {
              const prev = STEPS[stepIndex - 1];
              if (prev) setStep(prev.id);
            }}
          >
            <ArrowLeft className="h-4 w-4 mr-1" />
            Back
          </Button>
        ) : null}
        {step !== "payment" ? (
          <Button
            onClick={async () => {
              if (step === "party" && partyValidation) {
                toast({ title: "Complete party details", description: partyValidation, variant: "destructive" });
                return;
              }
              if (step === "party") {
                try {
                  await ensureLocalFarmerSavedToMaster();
                } catch (e) {
                  toast({
                    title: "Farmer Master",
                    description: e instanceof Error ? e.message : "Could not save new farmer.",
                    variant: "destructive",
                  });
                  return;
                }
              }
              if (step === "commodities" && commoditiesValidation) {
                toast({ title: "Commodities incomplete", description: commoditiesValidation, variant: "destructive" });
                return;
              }
              const next = STEPS[stepIndex + 1];
              if (next) setStep(next.id);
            }}
          >
            Next
            <ArrowRight className="h-4 w-4 ml-1" />
          </Button>
        ) : null}
      </div>
    </AppShell>
  );
}
