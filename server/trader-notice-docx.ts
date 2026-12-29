import {
  mandatoryPlaceholders,
  TRADER_NOTICE_PLACEHOLDERS,
  type TraderNoticeType,
} from "@shared/trader-notice";
import { readZip, zipDeflate } from "./trader-notice-zip";

function xmlEscape(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function xmlUnescape(value: string): string {
  return value
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'");
}

type ParaOpts = {
  bold?: boolean;
  underline?: boolean;
  align?: "left" | "center" | "right" | "both";
  /** Point size. Body text is 12; the notice title is 14. */
  size?: number;
  after?: number;
};

function paragraph(text: string, opts?: ParaOpts): string {
  const size = Math.round((opts?.size ?? 12) * 2);
  const align = opts?.align ?? "both";
  const jc = align === "left" ? "" : `<w:jc w:val="${align}"/>`;
  const bold = opts?.bold ? "<w:b/><w:bCs/>" : "";
  const underline = opts?.underline ? `<w:u w:val="single"/>` : "";
  const after = opts?.after ?? 120;
  return `<w:p><w:pPr>${jc}<w:spacing w:after="${after}" w:line="240" w:lineRule="auto"/></w:pPr><w:r><w:rPr>${bold}${underline}<w:sz w:val="${size}"/><w:szCs w:val="${size}"/><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri" w:cs="Calibri"/></w:rPr><w:t xml:space="preserve">${xmlEscape(text)}</w:t></w:r></w:p>`;
}

function legalSectPr(): string {
  return `<w:sectPr><w:pgSz w:w="12240" w:h="20160"/><w:pgMar w:top="720" w:right="864" w:bottom="720" w:left="864" w:header="360" w:footer="360"/></w:sectPr>`;
}

export function builtInNoticeTitle(noticeType: TraderNoticeType): string {
  return noticeType === "RENEWAL" ? "Renewal Notice" : "Late Renewal Notice";
}

export function buildDefaultNoticeDocx(noticeType: TraderNoticeType): Buffer {
  const body =
    noticeType === "RENEWAL"
      ? [
          paragraph("Renewal Notice", { bold: true, align: "center", size: 14, after: 80 }),
          paragraph("THE GOA AGRICULTURAL PRODUCE & LIVESTOCK MARKETING BOARD,", {
            bold: true,
            underline: true,
            align: "center",
            after: 40,
          }),
          paragraph("ARLEM, RAIA, SALCETE - GOA.", { bold: true, underline: true, align: "center", after: 40 }),
          paragraph("DATED: {{NOTICE_DATE}}.", { align: "right", after: 80 }),
          paragraph("CIRCULAR", { bold: true, align: "center", after: 120 }),
          paragraph(
            "All the Licensed Traders of The Goa Agricultural Produce & Livestock Marketing Board, dealing in agricultural notified commodities such as Coconut, Betelnut, Cashewnut, Banana, Potatoes, Onion, Pineapple, Papaya, Chickoo, Oranges, Chillies, Grapes, Brinjals, Sweet Potatoes, Milk, Ghee, Butter, Cattle, Eggs, Poultry, Apples, Barley, Flowers, Mossambi, Mangoes, Coconut Oil and Watermelon, are hereby informed that Licences granted to them for the Market Year {{CURRENT_MARKET_YEAR}} under the provisions of Section 53 of The Goa Agricultural Produce & Livestock Marketing (Promotion & Facilitation) Act, 2007 are to be renewed for the Market Year {{RENEWAL_MARKET_YEAR}} between {{START_DATE}} and {{LAST_DATE}}. Application forms for renewal of licences, along with renewal fees, shall be accepted at Head Office, Margao Main Yard, Arlem, Raia, Salcete-Goa and at all Yard Offices, located at Ponda, Sanquelim, Mapusa, Curchorem, Canacona, Pernem and Valpoi for areas under their respective jurisdiction till {{LAST_DATE}}.",
            { after: 160 },
          ),
          paragraph(
            "Trading in Agricultural Notified Commodities without holding valid licence is an offence under the Market Act, punishable with a fine and/or imprisonment. Therefore, all the traders should get their licences renewed for the Market Year {{RENEWAL_MARKET_YEAR}} by {{LAST_DATE}} after submitting monthly/quarterly returns, purchase/sale statements and paying all the dues such as Market Fee, Rent, interest, GST, House tax, Electricity bill etc. up to {{DUES_UPTO}}. Traders who have paid deposit amount at the Yard should also submit their monthly/quarterly returns.",
            { after: 160 },
          ),
          paragraph(
            "The traders who had obtained Licence by submitting Bank Guarantee should ensure that the Bank Guarantee is renewed, failing which Licence will not be considered for Renewal.",
            { bold: true, after: 160 },
          ),
          paragraph(
            "The Trade Licences issued before 31/03/2019 are based on the personal guarantor provided by the trader. You are directed to verify whether the person who had agreed to be the guarantor during the time of grant of licence is still willing to continue as guarantor to the respective trader.",
            { bold: true, after: 160 },
          ),
          paragraph(
            "A willingness letter may be obtained from the guarantor to that effect. Or else cash security of Rs 10,000/- may be obtained from such trader.",
            { bold: true, after: 160 },
          ),
          paragraph(
            "Traders while submitting application should submit a duly attested copy of Aadhaar Card, PAN Card, EPIC Card along with 2 passport size photograph, Email ID, Mobile number details and contact details to issue new licence Certificates.",
            { bold: true, after: 160 },
          ),
          paragraph(
            "Traders/Commission Agents should also submit the renewal applications of their Assistant/ Weighman/Hamal through respective Yard Office under which Assistant/Weighman/Hamal falls, along with their consent letter. The traders/commission agents should submit a list indicating the names of their Assistants and the place where the Assistants will operate on his behalf in the Market Area. Licence applications received after {{LAST_DATE}} shall be accepted only during the month of {{LATE_MONTH}}, on payment of late fee at the rate of 10% of the fee specified for registration up to {{LATE_FEE_DATE_1}}, and 25% from {{LATE_FEE_DATE_2}} to {{LATE_END_DATE}}.",
            { after: 160 },
          ),
          paragraph("{{SECRETARY_SIGNATURE}}", { align: "right", after: 40 }),
          paragraph("({{SECRETARY_NAME}})", { align: "right", after: 0 }),
          paragraph("SECRETARY", { bold: true, align: "right", after: 0 }),
          paragraph("The Goa Agricultural Produce & Livestock Marketing Board, Margao.", { align: "right", after: 160 }),
          paragraph("To,", { align: "left", after: 0 }),
          paragraph("M/s. {{TRADER_NAME}}, {{LICENSE_NO}} / {{LICENSE_CLASS}}", { align: "left", after: 0 }),
          paragraph("{{TRADER_ADDRESS}}", { align: "left", after: 0 }),
          paragraph("Contact No. {{CONTACT_NUMBER}}", { align: "left", after: 0 }),
        ].join("")
      : [
          paragraph("Late Renewal Notice", { bold: true, align: "center", size: 14, after: 120 }),
          paragraph("NO. GAPLMB/28/INSP-{{NOTICE_YEAR}}/", { bold: true, align: "right", after: 0 }),
          paragraph("OFFICE OF THE", { bold: true, align: "right", after: 0 }),
          paragraph("GOA AGRICULTURAL PRODUCE & LIVESTOCK", { bold: true, align: "right", after: 0 }),
          paragraph("MARKETING BOARD,", { bold: true, align: "right", after: 0 }),
          paragraph("ARLEM, RAIA, SALCETE - GOA.", { bold: true, align: "right", after: 0 }),
          paragraph("Dated: {{NOTICE_DATE}}.", { align: "right", after: 120 }),
          paragraph("To,", { align: "left", after: 0 }),
          paragraph("M/s. {{TRADER_NAME}}, {{LICENSE_NO}} / {{LICENSE_CLASS}}", { align: "left", after: 0 }),
          paragraph("{{TRADER_ADDRESS}}", { align: "left", after: 0 }),
          paragraph("Contact No. {{CONTACT_NUMBER}}", { align: "left", after: 120 }),
          paragraph("Sub:- Renewal of Licence for the Market Year {{RENEWAL_MARKET_YEAR}}", {
            bold: true,
            underline: true,
            align: "center",
          }),
          paragraph(
            "It is observed from this office record that you have not renewed your registration/ Licences for the Market Year {{RENEWAL_MARKET_YEAR}}, as stipulated under section 53 of The Goa Agricultural Produce & Livestock Marketing Board (Promotion and Facilitation) Act, 2007 read with Rule No. 71 (2) of The Goa Agricultural Produce & Livestock Marketing (Development and Regulation) Rules, 2007. Dealing in notified agricultural produce without holding a valid registration/Licence amounts to contravention of the Act, for which you are liable for prosecution as provided under section 61 of the above said Act.",
            { after: 200 },
          ),
          paragraph(
            "In view of the above, you are hereby informed that application for renewal of registration/Licence for previous years with late fee and Market Year {{RENEWAL_MARKET_YEAR}}, will be accepted by this office during the month of {{LATE_MONTH}}, on payment of late fee at the rate equivalent to 10% of fee specified for registration for delay of first fifteen days i.e. up to {{LATE_FEE_DATE_1}} and 25% thereafter w.e.f. {{LATE_FEE_DATE_2}} to {{LATE_END_DATE}}.",
            { bold: true, after: 200 },
          ),
          paragraph(
            "The traders who had obtained Licence by submitting Bank guarantee should ensure that Bank Guarantee is renewed, failing which Licence will not be considered for renewal.",
            { bold: true, after: 200 },
          ),
          paragraph(
            "The trader Licences issued before 2019 are based on personal guarantor provided by the trader. You are directed to verify whether the person who had agreed to be the guarantor during the time of grant of Licence is still willing to continue as guarantor to the respective trader.",
            { bold: true, after: 200 },
          ),
          paragraph(
            "A Willingness Letter may be obtained from the guarantor to that effect or else cash security of Rs.10000/- may be obtained from such traders.",
            { bold: true, after: 200 },
          ),
          paragraph(
            "Traders while submitting application should submit a duly attested copy of Aadhaar Card, PAN Card, EPIC Card along with 2 passport size photograph, Email ID, Mobile number details and contact details to issue new licence Certificates.",
            { bold: true, after: 200 },
          ),
          paragraph(
            "You are, therefore, requested to get your registration/Licence renewed, failing which we will be constrained to initiate action against you as per the provision of the Act and Rules, which please note.",
            { after: 200 },
          ),
          paragraph("Yours faithfully,", { align: "right", after: 40 }),
          paragraph("{{SECRETARY_SIGNATURE}}", { align: "right", after: 40 }),
          paragraph("({{SECRETARY_NAME}})", { align: "right", after: 0 }),
          paragraph("SECRETARY", { bold: true, align: "right", after: 0 }),
        ].join("");

  const documentXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"><w:body>${body}${legalSectPr()}</w:body></w:document>`;

  return zipDeflate([
    {
      name: "[Content_Types].xml",
      data: Buffer.from(
        `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="png" ContentType="image/png"/><Default Extension="jpeg" ContentType="image/jpeg"/><Default Extension="jpg" ContentType="image/jpeg"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>`,
      ),
    },
    {
      name: "_rels/.rels",
      data: Buffer.from(
        `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>`,
      ),
    },
    {
      name: "word/_rels/document.xml.rels",
      data: Buffer.from(
        `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"></Relationships>`,
      ),
    },
    { name: "word/document.xml", data: Buffer.from(documentXml) },
  ]);
}

function replacePlaceholdersInXml(xml: string, values: Record<string, string>): string {
  return xml.replace(/<w:p[\s\S]*?<\/w:p>/g, (paragraphXml) => {
    const texts = [...paragraphXml.matchAll(/<w:t([^>]*)>([\s\S]*?)<\/w:t>/g)];
    if (texts.length === 0) return paragraphXml;
    const joined = xmlUnescape(texts.map((m) => m[2] ?? "").join(""));
    if (!joined.includes("{{")) return paragraphXml;
    let replaced = joined;
    for (const [key, value] of Object.entries(values)) {
      replaced = replaced.split(`{{${key}}}`).join(value);
      replaced = replaced.split(`{{ ${key} }}`).join(value);
    }
    let first = true;
    return paragraphXml.replace(/<w:t([^>]*)>([\s\S]*?)<\/w:t>/g, () => {
      if (!first) return `<w:t xml:space="preserve"></w:t>`;
      first = false;
      return `<w:t xml:space="preserve">${xmlEscape(replaced)}</w:t>`;
    });
  });
}

export function detectDocxPlaceholders(docx: Buffer): string[] {
  const files = readZip(docx);
  const xml = files.get("word/document.xml")?.toString("utf8") ?? "";
  const text = xmlUnescape(xml.replace(/<[^>]+>/g, ""));
  const found = new Set<string>();
  for (const match of text.matchAll(/\{\{\s*([A-Z0-9_]+)\s*\}\}/g)) {
    if (match[1]) found.add(match[1]);
  }
  return [...found];
}

export function validateTemplatePlaceholders(
  noticeType: TraderNoticeType,
  placeholders: string[],
): { ok: boolean; unsupported: string[]; missing: string[] } {
  const supported = new Set<string>(TRADER_NOTICE_PLACEHOLDERS);
  const unsupported = placeholders.filter((p) => !supported.has(p));
  const missing = mandatoryPlaceholders(noticeType).filter((p) => !placeholders.includes(p));
  return { ok: unsupported.length === 0 && missing.length === 0, unsupported, missing };
}

export type DocxStyledParagraph = {
  text: string;
  bold: boolean;
  underline: boolean;
  align: "left" | "center" | "right" | "both";
  sizePt: number;
  /** Space after the paragraph, in points. */
  afterPt: number;
  /** True when this paragraph is the secretary signature placeholder or image. */
  signature: boolean;
};

export function extractDocxParagraphs(docx: Buffer): string[] {
  return extractDocxStyledParagraphs(docx).map((p) => p.text);
}

export function extractDocxStyledParagraphs(docx: Buffer): DocxStyledParagraph[] {
  const files = readZip(docx);
  const xml = files.get("word/document.xml")?.toString("utf8") ?? "";
  const paragraphs: DocxStyledParagraph[] = [];
  for (const block of xml.matchAll(/<w:p[\s\S]*?<\/w:p>/g)) {
    const para = block[0];
    const texts = [...para.matchAll(/<w:t[^>]*>([\s\S]*?)<\/w:t>/g)].map((m) => xmlUnescape(m[1] ?? ""));
    const jc = /<w:jc[^>]*w:val="([^"]+)"/.exec(para)?.[1] ?? "left";
    const align = jc === "center" || jc === "right" || jc === "both" ? jc : "left";
    const sizeHalf = Number(/<w:sz[^>]*w:val="(\d+)"/.exec(para)?.[1] ?? "24");
    const afterTwip = Number(/<w:spacing[^>]*w:after="(\d+)"/.exec(para)?.[1] ?? "120");
    const text = texts.join("");
    paragraphs.push({
      text,
      bold: /<w:b[\s/>]/.test(para) && !/<w:b[^>]*w:val="(?:0|false)"/.test(para),
      underline: /<w:u[\s/>]/.test(para) && !/<w:u[^>]*w:val="none"/.test(para),
      align,
      sizePt: Number.isFinite(sizeHalf) && sizeHalf > 0 ? sizeHalf / 2 : 12,
      afterPt: Number.isFinite(afterTwip) ? afterTwip / 20 : 6,
      signature:
        text.includes("[[SECRETARY_SIGNATURE]]") ||
        para.includes("SecretarySignature") ||
        para.includes("secretary-signature"),
    });
  }
  return paragraphs;
}

export function readDocxPageSize(docx: Buffer): { widthPt: number; heightPt: number; landscape: boolean } {
  const files = readZip(docx);
  const xml = files.get("word/document.xml")?.toString("utf8") ?? "";
  const sz = /<w:pgSz[^>]*w:w="(\d+)"[^>]*w:h="(\d+)"/.exec(xml) ?? /<w:pgSz[^>]*w:h="(\d+)"[^>]*w:w="(\d+)"/.exec(xml);
  let wTwip = 12240;
  let hTwip = 20160;
  if (sz) {
    if (sz[0].includes(`w:w="${sz[1]}"`) && sz[0].indexOf("w:w") < sz[0].indexOf("w:h")) {
      wTwip = Number(sz[1]);
      hTwip = Number(sz[2]);
    } else if (/w:w="(\d+)"/.test(sz[0]) && /w:h="(\d+)"/.test(sz[0])) {
      wTwip = Number(/w:w="(\d+)"/.exec(sz[0])?.[1] ?? wTwip);
      hTwip = Number(/w:h="(\d+)"/.exec(sz[0])?.[1] ?? hTwip);
    }
  }
  const widthPt = wTwip / 20;
  const heightPt = hTwip / 20;
  return { widthPt, heightPt, landscape: widthPt > heightPt };
}

function ensureDocumentNamespaces(xml: string): string {
  let next = xml;
  if (!next.includes("xmlns:r=")) {
    next = next.replace(
      "<w:document",
      `<w:document xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"`,
    );
  }
  if (!next.includes("xmlns:wp=")) {
    next = next.replace(
      "<w:document",
      `<w:document xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing"`,
    );
  }
  if (!next.includes("xmlns:a=")) {
    next = next.replace("<w:document", `<w:document xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"`);
  }
  if (!next.includes("xmlns:pic=")) {
    next = next.replace(
      "<w:document",
      `<w:document xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"`,
    );
  }
  return next;
}

function signatureDrawingXml(): string {
  const cx = 1600200;
  const cy = 571500;
  return `<w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="${cx}" cy="${cy}"/><wp:docPr id="1" name="SecretarySignature"/><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic><pic:nvPicPr><pic:cNvPr id="0" name="signature"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="rIdSecretarySig"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r>`;
}

function insertSignatureIntoFiles(
  files: Map<string, Buffer>,
  signature: { buffer: Buffer; ext: "png" | "jpeg" },
): void {
  const mediaName = `word/media/secretary-signature.${signature.ext}`;
  files.set(mediaName, signature.buffer);

  let rels = files.get("word/_rels/document.xml.rels")?.toString("utf8");
  if (!rels) {
    rels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"></Relationships>`;
  }
  if (!rels.includes("rIdSecretarySig")) {
    rels = rels.replace(
      "</Relationships>",
      `<Relationship Id="rIdSecretarySig" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/secretary-signature.${signature.ext}"/></Relationships>`,
    );
  }
  files.set("word/_rels/document.xml.rels", Buffer.from(rels, "utf8"));

  let types = files.get("[Content_Types].xml")?.toString("utf8") ?? "";
  if (types && !types.includes(`Extension="${signature.ext}"`) && !types.includes(`Extension="jpg"`)) {
    types = types.replace(
      "</Types>",
      `<Default Extension="${signature.ext}" ContentType="${signature.ext === "png" ? "image/png" : "image/jpeg"}"/></Types>`,
    );
    files.set("[Content_Types].xml", Buffer.from(types, "utf8"));
  }

  const xml = files.get("word/document.xml")?.toString("utf8");
  if (!xml) return;
  let next = ensureDocumentNamespaces(xml);
  next = next.replace(/<w:p[\s\S]*?<\/w:p>/g, (paragraphXml) => {
    const texts = [...paragraphXml.matchAll(/<w:t[^>]*>([\s\S]*?)<\/w:t>/g)].map((m) => xmlUnescape(m[1] ?? "")).join("");
    if (!texts.includes("[[SECRETARY_SIGNATURE]]")) return paragraphXml;
    return `<w:p><w:pPr><w:jc w:val="right"/></w:pPr>${signatureDrawingXml()}</w:p>`;
  });
  files.set("word/document.xml", Buffer.from(next, "utf8"));
}

export function populateNoticeDocx(
  docx: Buffer,
  values: Record<string, string>,
  signature?: { buffer: Buffer; mime: string } | null,
): Buffer {
  const files = readZip(docx);
  if (!files.has("word/document.xml")) throw new Error("Uploaded file is not a valid Word document.");
  const fill = { ...values, SECRETARY_SIGNATURE: signature ? "[[SECRETARY_SIGNATURE]]" : "" };
  for (const [name, data] of [...files.entries()]) {
    if (name.startsWith("word/") && name.endsWith(".xml")) {
      files.set(name, Buffer.from(replacePlaceholdersInXml(data.toString("utf8"), fill), "utf8"));
    }
  }
  if (signature?.buffer?.length) {
    const ext = signature.mime.includes("png") ? "png" : "jpeg";
    try {
      insertSignatureIntoFiles(files, { buffer: signature.buffer, ext });
    } catch (e) {
      console.warn("[trader-notice] signature insert skipped", e);
    }
  } else {
    const xml = files.get("word/document.xml")?.toString("utf8");
    if (xml) {
      files.set(
        "word/document.xml",
        Buffer.from(replacePlaceholdersInXml(xml, { SECRETARY_SIGNATURE: "" }).replace(/\[\[SECRETARY_SIGNATURE\]\]/g, ""), "utf8"),
      );
    }
  }
  return zipDeflate([...files.entries()].map(([name, data]) => ({ name, data })));
}

export function defaultMapping(): Record<string, string> {
  return Object.fromEntries(TRADER_NOTICE_PLACEHOLDERS.map((key) => [key, key]));
}

export function mappingComplete(noticeType: TraderNoticeType, mapping: Record<string, string>): boolean {
  return mandatoryPlaceholders(noticeType).every((key) => Boolean(String(mapping[key] ?? "").trim()));
}
