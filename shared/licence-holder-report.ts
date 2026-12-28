/** Licence holder list (IOMS Reports & Export): shared by the on-screen report and the Excel file. */

export const CONTACT_NOT_AVAILABLE = "Not available";

/** Imported licences carry placeholder text such as "Imported - N/A" when no number was on record. */
export function licenceContactNumberDisplay(mobile: unknown): string {
  const value = String(mobile ?? "").trim();
  return /\d/.test(value) ? value : CONTACT_NOT_AVAILABLE;
}

/** Address on one line: imported addresses may contain line breaks and repeated spaces. */
export function licenceAddressDisplay(address: unknown): string {
  return String(address ?? "")
    .replace(/\s+/g, " ")
    .trim();
}
