/**
 * Open server-generated IOMS receipt PDF directly in a new browser tab for
 * on-screen viewing and direct printing (without downloading first).
 */
export function openIomsReceiptPdfInBrowser(receiptId: string): void {
  if (!receiptId || typeof window === "undefined") return;
  const url = `/api/ioms/receipts/${encodeURIComponent(receiptId)}/pdf?inline=1`;
  window.open(url, "_blank", "noopener,noreferrer");
}

/** Download server-generated IOMS receipt PDF to the user's downloads folder. */
export async function downloadIomsReceiptPdf(receiptId: string, receiptNo: string): Promise<void> {
  const res = await fetch(`/api/ioms/receipts/${encodeURIComponent(receiptId)}/pdf`, {
    credentials: "include",
  });
  if (!res.ok) {
    const t = await res.text();
    throw new Error(t || res.statusText);
  }
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `receipt-${receiptNo.replace(/[^\w.-]+/g, "_")}.pdf`;
  a.click();
  URL.revokeObjectURL(url);
}
