import { loadPdfDocumentConstructor } from "./pdfkit-loader";
import { pdfSafeText } from "./pdf-safe-text";
import { extractDocxParagraphs, readDocxPageSize } from "./trader-notice-docx";

const LEGAL_WIDTH = 612;
const LEGAL_HEIGHT = 1008;

export interface PdfValidationResult {
  ok: boolean;
  reason?: string;
  pageCount: number;
  width: number;
  height: number;
}

function countPdfPages(latin1: string): number {
  const pageObjects = latin1.match(/\/Type\s*\/Page(?![sA-Za-z])/g);
  if (pageObjects && pageObjects.length > 0) return pageObjects.length;
  const count = /\/Type\s*\/Pages[\s\S]{0,400}?\/Count\s+(\d+)/.exec(latin1);
  return count ? Number(count[1]) : 0;
}

function firstMediaBox(latin1: string): { width: number; height: number } | null {
  const m = /\/MediaBox\s*\[\s*([0-9.\-]+)\s+([0-9.\-]+)\s+([0-9.\-]+)\s+([0-9.\-]+)\s*\]/.exec(latin1);
  if (!m) return null;
  const x1 = Number(m[1]);
  const y1 = Number(m[2]);
  const x2 = Number(m[3]);
  const y2 = Number(m[4]);
  return { width: Math.abs(x2 - x1), height: Math.abs(y2 - y1) };
}

export function validateLegalSinglePagePdf(
  pdf: Buffer,
  expected: { landscape: boolean },
): PdfValidationResult {
  if (!pdf.subarray(0, 5).toString("utf8").startsWith("%PDF")) {
    return { ok: false, reason: "Document conversion did not produce a PDF.", pageCount: 0, width: 0, height: 0 };
  }
  const latin1 = pdf.toString("latin1");
  const pageCount = countPdfPages(latin1);
  const box = firstMediaBox(latin1);
  if (!box) {
    return { ok: false, reason: "PDF page size could not be read.", pageCount, width: 0, height: 0 };
  }
  const width = box.width;
  const height = box.height;
  const legalPortrait = Math.abs(width - LEGAL_WIDTH) <= 6 && Math.abs(height - LEGAL_HEIGHT) <= 6;
  const legalLandscape = Math.abs(width - LEGAL_HEIGHT) <= 6 && Math.abs(height - LEGAL_WIDTH) <= 6;
  if (pageCount !== 1) {
    return {
      ok: false,
      reason: pageCount > 1 ? "Content overflow: the notice extends beyond one page." : "PDF page count could not be confirmed.",
      pageCount,
      width,
      height,
    };
  }
  if (expected.landscape) {
    if (!legalLandscape) {
      return { ok: false, reason: "PDF is not Legal size in the template orientation.", pageCount, width, height };
    }
  } else if (!legalPortrait) {
    return { ok: false, reason: "PDF is not Legal size (8.5 × 14 inches).", pageCount, width, height };
  }
  return { ok: true, pageCount, width, height };
}

export async function renderNoticePdfFromDocx(args: {
  docx: Buffer;
  signature?: Buffer | null;
}): Promise<{ pdf: Buffer; overflow: boolean }> {
  const PDFDocument = await loadPdfDocumentConstructor();
  const page = readDocxPageSize(args.docx);
  const landscape = page.landscape;
  const size: [number, number] = landscape ? [LEGAL_HEIGHT, LEGAL_WIDTH] : [LEGAL_WIDTH, LEGAL_HEIGHT];
  const margin = 36;
  const doc = new PDFDocument({ size, margin, autoFirstPage: true });
  const chunks: Buffer[] = [];
  doc.on("data", (c: Buffer) => chunks.push(c));
  const done = new Promise<Buffer>((resolve, reject) => {
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);
  });

  const paragraphs = extractDocxParagraphs(args.docx);
  const contentWidth = size[0] - margin * 2;
  const bottom = size[1] - margin;
  let overflow = false;

  for (const raw of paragraphs) {
    const text = raw.trim();
    if (text === "[[SECRETARY_SIGNATURE]]" || text === "") {
      if (text === "[[SECRETARY_SIGNATURE]]" && args.signature?.length) {
        if (doc.y + 48 > bottom) overflow = true;
        try {
          doc.image(args.signature, margin, doc.y, { fit: [140, 46] });
          doc.y += 50;
        } catch {
          doc.moveDown(0.4);
        }
      } else {
        doc.moveDown(0.35);
      }
      continue;
    }
    const upper = text.toUpperCase();
    const heading =
      upper === "CIRCULAR" ||
      upper === "SECRETARY" ||
      upper === "OFFICE OF THE" ||
      text.startsWith("THE GOA AGRICULTURAL") ||
      text.startsWith("GOA AGRICULTURAL") ||
      text.startsWith("MARKETING BOARD") ||
      text.startsWith("NO. GAPLMB");
    doc.font(heading ? "Times-Bold" : "Times-Roman").fontSize(heading ? 11 : 9);
    const align = heading && !text.startsWith("NO. GAPLMB") ? "center" : "left";
    const height = doc.heightOfString(pdfSafeText(text), { width: contentWidth, align });
    if (doc.y + height > bottom) overflow = true;
    doc.text(pdfSafeText(text), margin, doc.y, { width: contentWidth, align });
    doc.moveDown(0.25);
  }

  if (doc.bufferedPageRange().count > 1) overflow = true;
  doc.end();
  const pdf = await done;
  return { pdf, overflow };
}
