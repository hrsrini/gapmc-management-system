/** Mandatory reasons when editing Account No. / Bank / Branch / IFSC. */
export const BANK_ACCOUNT_CHANGE_REASONS = [
  "Bank Merger",
  "Account Number Updation by Bank",
  "New IFSC Code",
  "Merger with Another Branch",
  "Shifting of Branch Premises to a Different Location",
  "Other",
] as const;

export type BankAccountChangeReason = (typeof BANK_ACCOUNT_CHANGE_REASONS)[number];

export function isBankAccountChangeReason(v: string): v is BankAccountChangeReason {
  return (BANK_ACCOUNT_CHANGE_REASONS as readonly string[]).includes(v);
}

export type BankAccountDetailSnapshot = {
  accountNumber: string;
  bankName: string;
  branch: string;
  ifscCode: string;
};

export function bankAccountDetailsEqual(a: BankAccountDetailSnapshot, b: BankAccountDetailSnapshot): boolean {
  return (
    a.accountNumber === b.accountNumber &&
    a.bankName === b.bankName &&
    a.branch === b.branch &&
    a.ifscCode === b.ifscCode
  );
}
