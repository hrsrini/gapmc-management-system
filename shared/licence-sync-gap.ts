/** A License app licence that is missing from Trader Licences, or listed with a yard that needs correcting. */
export type LicenceSyncGap = {
  applicationId: string | null;
  licenceNo: string | null;
  name: string | null;
  /** Yard as typed in the License app. */
  yard: string | null;
  reason: string;
  /** True when the licence is not in Trader Licences at all. */
  missing: boolean;
};
