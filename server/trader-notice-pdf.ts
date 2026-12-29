import fs from "fs";
import path from "path";
import { loadPdfDocumentConstructor } from "./pdfkit-loader";
import { pdfSafeText } from "./pdf-safe-text";
import { extractDocxStyledParagraphs, readDocxPageSize } from "./trader-notice-docx";
import { readZip } from "./trader-notice-zip";

const LEGAL_WIDTH = 612;
const LEGAL_HEIGHT = 1008;
const FONT_REGULAR = "NoticeBody";
const FONT_BOLD = "NoticeBody-Bold";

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

function existingFile(candidates: string[]): string | null {
  for (const file of candidates) {
    try {
      if (file && fs.existsSync(file)) return file;
    } catch {
      /* ignore */
    }
  }
  return null;
}

/** Calibri when the machine has it; otherwise Carlito, which is metric-compatible with Calibri. */
function resolveNoticeFonts(): { regular: string; bold: string } | null {
  const bundled = [
    path.join(process.cwd(), "server", "fonts"),
    path.join(process.cwd(), "dist", "fonts"),
    path.join(process.cwd(), "fonts"),
  ];
  const pairs: Array<[string, string]> = [
    ["C:\\Windows\\Fonts\\calibri.ttf", "C:\\Windows\\Fonts\\calibrib.ttf"],
    ["/usr/share/fonts/truetype/msttcorefonts/Calibri.ttf", "/usr/share/fonts/truetype/msttcorefonts/CalibriBold.ttf"],
    ...bundled.map(
      (dir) => [path.join(dir, "Carlito-Regular.ttf"), path.join(dir, "Carlito-Bold.ttf")] as [string, string],
    ),
    ["/usr/share/fonts/truetype/crosextra/Carlito-Regular.ttf", "/usr/share/fonts/truetype/crosextra/Carlito-Bold.ttf"],
  ];
  for (const [regular, bold] of pairs) {
    if (existingFile([regular]) && existingFile([bold])) return { regular, bold };
  }
  return null;
}

function noticeSize(text: string, sizePt: number): number {
  const title = text === "Renewal Notice" || text === "Late Renewal Notice";
  if (title) return 14;
  return Math.max(12, sizePt || 12);
}

/** Signature inserted into the populated Word file, used when the caller does not pass the image. */
function signatureFromDocx(docx: Buffer): Buffer | null {
  try {
    const files = readZip(docx);
    for (const [name, data] of files) {
      if (/^word\/media\/secretary-signature\.(png|jpe?g)$/i.test(name) && data.length) return data;
    }
  } catch {
    /* ignore */
  }
  return null;
}

function drawSignature(
  doc: { y: number; image: (src: Buffer, x: number, y: number, opts: { fit: [number, number] }) => void; moveDown: (n: number) => void },
  signature: Buffer,
  x: number,
  bottom: number,
): boolean {
  const sigW = 150;
  const sigH = 48;
  const overflow = doc.y + sigH > bottom;
  try {
    doc.image(signature, x, doc.y, { fit: [sigW, sigH] });
    doc.y += sigH + 4;
  } catch {
    doc.moveDown(0.6);
  }
  return overflow;
}

export async function renderNoticePdfFromDocx(args: {
  docx: Buffer;
  signature?: Buffer | null;
}): Promise<{ pdf: Buffer; overflow: boolean }> {
  const PDFDocument = await loadPdfDocumentConstructor();
  const page = readDocxPageSize(args.docx);
  const landscape = page.landscape;
  const size: [number, number] = landscape ? [LEGAL_HEIGHT, LEGAL_WIDTH] : [LEGAL_WIDTH, LEGAL_HEIGHT];
  const margin = 42;
  const doc = new PDFDocument({ size, margin, autoFirstPage: true });
  const fonts = resolveNoticeFonts();
  if (fonts) {
    doc.registerFont(FONT_REGULAR, fonts.regular);
    doc.registerFont(FONT_BOLD, fonts.bold);
  }
  const chunks: Buffer[] = [];
  doc.on("data", (c: Buffer) => chunks.push(c));
  const done = new Promise<Buffer>((resolve, reject) => {
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);
  });

  const paragraphs = extractDocxStyledParagraphs(args.docx);
  const signature = args.signature?.length ? args.signature : signatureFromDocx(args.docx);
  const contentWidth = size[0] - margin * 2;
  const bottom = size[1] - margin;
  let overflow = false;

  for (const para of paragraphs) {
    const text = para.text.trim();
    if (para.signature || text === "[[SECRETARY_SIGNATURE]]") {
      if (signature?.length) {
        const x = para.align === "right" ? margin + contentWidth - 150 : margin;
        if (drawSignature(doc, signature, x, bottom)) overflow = true;
      } else {
        doc.moveDown(0.8);
      }
      continue;
    }
    if (text === "") {
      doc.moveDown(0.35);
      continue;
    }
    const fontSize = noticeSize(text, para.sizePt);
    const fontName = fonts
      ? para.bold || text === "Renewal Notice" || text === "Late Renewal Notice"
        ? FONT_BOLD
        : FONT_REGULAR
      : para.bold
        ? "Helvetica-Bold"
        : "Helvetica";
    doc.font(fontName).fontSize(fontSize);
    const align = para.align === "both" ? "justify" : para.align;
    const safe = pdfSafeText(text);
    const height = doc.heightOfString(safe, { width: contentWidth, align });
    if (doc.y + height > bottom) overflow = true;
    doc.text(safe, margin, doc.y, { width: contentWidth, align, underline: para.underline });
    doc.y += Math.max(4, para.afterPt);
  }

  if (doc.bufferedPageRange().count > 1) overflow = true;
  doc.end();
  const pdf = await done;
  return { pdf, overflow };
}
