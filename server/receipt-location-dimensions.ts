/**
 * Resolve the four receipt location dimensions from Active Login + accounting yard.
 *
 * HO Active Login collection:
 *   Active Login = Collection = Original (HO); Accounting = liability yard; series from HO.
 * Yard / CheckPost login:
 *   All four = Active Login (typically same as accounting for home-yard collections).
 */
import type { Request } from "express";

export type ReceiptLocationDimensions = {
  /** Legacy column — stored as accounting location for settlement reports. */
  yardId: string;
  activeLoginLocationId: string;
  collectionLocationId: string;
  accountingLocationId: string;
  originalTransactionLocationId: string;
  collectionAccountId: string | null;
  parentTransactionId: string | null;
  /** Yard id used for receipt number sequence (collection location). */
  seriesYardId: string;
};

export function resolveReceiptLocationDimensions(
  req: Request | null | undefined,
  args: {
    /** Liability / home yard (trader licence, premises, invoice yard). */
    accountingLocationId: string;
    /** Override original transaction location (drafts / refunds). */
    originalTransactionLocationId?: string | null;
    /** Override collection location (rare; default Active Login or accounting). */
    collectionLocationId?: string | null;
    collectionAccountId?: string | null;
    parentTransactionId?: string | null;
  },
): ReceiptLocationDimensions {
  const accounting = String(args.accountingLocationId ?? "").trim();
  if (!accounting) {
    throw new Error("accountingLocationId is required");
  }

  const activeLogin =
    String(req?.user?.activeLoginLocationId ?? req?.session?.activeLoginLocationId ?? "").trim() ||
    null;
  const ho = Boolean(req?.headOfficeCentralBypass);

  let collection =
    String(args.collectionLocationId ?? "").trim() ||
    (ho && activeLogin ? activeLogin : null) ||
    activeLogin ||
    accounting;

  // Yard login: collection stays on Active Login (or accounting when no session).
  if (!ho && activeLogin) {
    collection = String(args.collectionLocationId ?? "").trim() || activeLogin;
  }

  const original =
    String(args.originalTransactionLocationId ?? "").trim() || collection;

  const active = activeLogin || collection;

  return {
    yardId: accounting,
    activeLoginLocationId: active,
    collectionLocationId: collection,
    accountingLocationId: accounting,
    originalTransactionLocationId: original,
    collectionAccountId:
      args.collectionAccountId != null && String(args.collectionAccountId).trim()
        ? String(args.collectionAccountId).trim()
        : null,
    parentTransactionId:
      args.parentTransactionId != null && String(args.parentTransactionId).trim()
        ? String(args.parentTransactionId).trim()
        : null,
    seriesYardId: collection,
  };
}
