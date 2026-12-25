import { loadPdfDocumentConstructor } from "./pdfkit-loader";
import { pdfSafeText } from "./pdf-safe-text";
import {
  renewalNoticePeriod,
  renewalNoticePremisesLine,
  renewalNoticeReference,
  ymdToNoticeDate,
} from "@shared/renewal-notice";

const PAGE_LEFT = 50;
const PAGE_RIGHT = 545;
const CONTENT_WIDTH = PAGE_RIGHT - PAGE_LEFT;

function textOrDash(value: string | null | undefined): string {
  const s = String(value ?? "").trim();
  return s || "—";
}

export async function buildRenewalNoticePdf(args: {
  notice: {
    noticeNo: string;
    noticeDate: string;
    lastDateToRenew: string | null;
    versionNo: number;
  };
  agreement: {
    agreementNo: string;
    allotteeName: string;
    fromDate: string;
    toDate: string;
    renewalTenureMonths?: number | null;
    premises?: Array<{ premisesId?: string; assetType?: string }>;
  };
  location?: {
    name?: string | null;
    code?: string | null;
    address?: string | null;
    partyName?: string | null;
  } | null;
}): Promise<Buffer> {
  const PDFDocument = await loadPdfDocumentConstructor();
  const doc = new PDFDocument({ size: "A4", margin: PAGE_LEFT });
  const chunks: Buffer[] = [];
  doc.on("data", (c: Buffer) => chunks.push(c));

  const locationName = textOrDash(args.location?.name);
  const locationAddress = String(args.location?.address ?? "").trim();
  const partyName = textOrDash(args.location?.partyName);
  const premises = args.agreement.premises ?? [];
  const premisesIds = premises.map((p) => String(p.premisesId ?? "").trim()).filter(Boolean);
  const period = renewalNoticePeriod({
    agreementToDate: args.agreement.toDate,
    tenureMonths: args.agreement.renewalTenureMonths,
  });
  const reference = renewalNoticeReference({
    premisesIds,
    locationCode: String(args.location?.code ?? ""),
    noticeDate: args.notice.noticeDate,
  });

  const regular = "Times-Roman";
  const bold = "Times-Bold";

  doc.font(bold).fontSize(13).text(pdfSafeText("NOTICE"), PAGE_LEFT, 46, { underline: true });

  const headerX = 300;
  const headerW = PAGE_RIGHT - headerX;
  let headerY = 46;
  const headerLines = [
    `NO. ${reference}`,
    "OFFICE OF THE",
    "GOA AGRICULTURAL PRODUCE &",
    "LIVESTOCK MARKETING BOARD,",
    locationName.toUpperCase(),
    locationAddress ? `${locationAddress.toUpperCase()}` : "",
  ].filter(Boolean);
  doc.font(bold).fontSize(10);
  for (const line of headerLines) {
    doc.text(pdfSafeText(line), headerX, headerY, { width: headerW });
    headerY = doc.y;
  }
  headerY += 10;
  doc.font(bold).fontSize(11).text(pdfSafeText(`DATE :- ${ymdToNoticeDate(args.notice.noticeDate)}`), headerX, headerY, {
    width: headerW,
    underline: true,
  });

  let y = Math.max(doc.y, 168) + 8;
  doc.font(regular).fontSize(11);
  const toLines = [
    "To,",
    `${textOrDash(args.agreement.allotteeName)},`,
    ...premises.map((p) => `${renewalNoticePremisesLine({ assetType: p.assetType, premisesId: p.premisesId })},`),
    `${locationName},`,
    locationAddress ? `${locationAddress}` : "",
  ].filter((line) => line !== "");
  for (const line of toLines) {
    doc.text(pdfSafeText(line), PAGE_LEFT, y, { width: 280 });
    y = doc.y;
  }

  y += 16;
  const subject = "Sub: - Renewal of Leave & Licence Agreement.";
  doc.font(bold).fontSize(12).text(pdfSafeText(subject), PAGE_LEFT, y, {
    width: CONTENT_WIDTH,
    align: "center",
    underline: true,
  });

  y = doc.y + 14;
  doc.font(regular).fontSize(11).text(pdfSafeText("Sir,"), PAGE_LEFT, y);
  y = doc.y + 10;

  const dated = ymdToNoticeDate(args.agreement.fromDate);
  const expiry = ymdToNoticeDate(args.agreement.toDate);
  const renewFrom = ymdToNoticeDate(period.fromDate);
  const renewTo = ymdToNoticeDate(period.toDate);
  const executeBy = ymdToNoticeDate(period.executeByDate);

  const writeDate = (value: string, continued: boolean, trailingSpace = true) => {
    // PDFKit drops a leading space on the text that follows an underlined continued segment.
    doc.font(bold).text(pdfSafeText(trailingSpace ? `${value} ` : value), { underline: true, continued });
  };
  const writePlain = (value: string, continued: boolean) => {
    doc.font(regular).text(pdfSafeText(value), { underline: false, continued });
  };

  doc.font(regular).fontSize(11);
  doc.text(pdfSafeText("        It is to inform you that Leave & Licence Agreement dated "), PAGE_LEFT, y, {
    width: CONTENT_WIDTH,
    align: "justify",
    underline: false,
    continued: true,
  });
  writeDate(dated, true);
  writePlain("executed with the office is expiring on ", true);
  writeDate(expiry, true, false);
  writePlain(".", false);

  y = doc.y + 10;
  doc.font(regular).text(
    pdfSafeText("        In this connection you are requested to renew it with further period w.e.f. "),
    PAGE_LEFT,
    y,
    {
      width: CONTENT_WIDTH,
      align: "justify",
      underline: false,
      continued: true,
    },
  );
  writeDate(renewFrom, true);
  writePlain("to ", true);
  writeDate(renewTo, true);
  writePlain(
    `for ${period.months} months within 7 days from the date of receipt of this notice, failure to execute the Leave & Licence Agreement on or before `,
    true,
  );
  writeDate(executeBy, true);
  writePlain(
    "it will be treated that you are not interested to continue for further period. You are also liable to be evicted from the premises without any further notice by filing the case before 'Estate officer' as provided under The Goa Public Premises (Eviction of unauthorized occupants) Act, 1988.",
    false,
  );

  y = doc.y + 28;
  doc.font(regular).fontSize(11).text(pdfSafeText("Yours faithfully,"), PAGE_LEFT, y, {
    width: CONTENT_WIDTH,
    align: "right",
  });

  const signX = 300;
  const signW = PAGE_RIGHT - signX;
  y = doc.y + 36;
  doc.font(bold).fontSize(11).text(pdfSafeText(partyName), signX, y, { width: signW, align: "right" });
  if (locationAddress) {
    doc.font(regular).text(pdfSafeText(locationAddress), signX, doc.y, { width: signW, align: "right" });
  } else {
    doc.font(regular).text(pdfSafeText(locationName), signX, doc.y, { width: signW, align: "right" });
  }

  doc
    .font(regular)
    .fontSize(10)
    .text(
      pdfSafeText(
        "Copy Submitted to: - The Secretary. The Goa Agricultural Produce & Livestock Marketing Board, for information Please.",
      ),
      PAGE_LEFT,
      760,
      { width: CONTENT_WIDTH },
    );

  doc.end();
  await new Promise<void>((resolve) => doc.on("end", () => resolve()));
  return Buffer.concat(chunks);
}
