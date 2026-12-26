import { spawn, type ChildProcessWithoutNullStreams } from "child_process";
import fs from "fs";
import os from "os";
import path from "path";
import { randomUUID } from "crypto";

function exists(p: string): boolean {
  try {
    return fs.existsSync(p);
  } catch {
    return false;
  }
}

function findSoffice(): string | null {
  const candidates = [
    process.env.LIBREOFFICE_PATH,
    "soffice",
    "libreoffice",
    "C:\\Program Files\\LibreOffice\\program\\soffice.exe",
    "C:\\Program Files (x86)\\LibreOffice\\program\\soffice.exe",
    "/usr/bin/soffice",
    "/usr/bin/libreoffice",
  ].filter((v): v is string => Boolean(v));
  for (const c of candidates) {
    if (c === "soffice" || c === "libreoffice") continue;
    if (exists(c)) return c;
  }
  return process.platform === "win32" ? null : "soffice";
}

function findWord(): string | null {
  const p = "C:\\Program Files\\Microsoft Office\\root\\Office16\\WINWORD.EXE";
  return exists(p) ? p : null;
}

function run(cmd: string, args: string[], timeoutMs: number): Promise<void> {
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, args, { windowsHide: true });
    const timer = setTimeout(() => {
      child.kill();
      reject(new Error("Document conversion timed out."));
    }, timeoutMs);
    let stderr = "";
    child.stderr?.on("data", (d) => {
      stderr += String(d);
    });
    child.on("error", (err) => {
      clearTimeout(timer);
      reject(err);
    });
    child.on("exit", (code) => {
      clearTimeout(timer);
      if (code === 0) resolve();
      else reject(new Error(stderr.trim() || `Conversion failed with code ${code}`));
    });
  });
}

async function convertWithLibreOffice(docxPath: string, outDir: string): Promise<string> {
  const soffice = findSoffice();
  if (!soffice) throw new Error("LibreOffice is not available.");
  await run(
    soffice,
    ["--headless", "--norestore", "--convert-to", "pdf", "--outdir", outDir, docxPath],
    60000,
  );
  const pdfPath = path.join(outDir, path.basename(docxPath, path.extname(docxPath)) + ".pdf");
  if (!exists(pdfPath)) throw new Error("LibreOffice did not produce a PDF.");
  return pdfPath;
}

class WordSession {
  private child: ChildProcessWithoutNullStreams | null = null;
  private queue: Promise<void> = Promise.resolve();
  private stdoutBuf = "";
  private lineWaiters: Array<{
    resolve: (line: string) => void;
    reject: (err: Error) => void;
    timer: NodeJS.Timeout;
    expected?: string;
  }> = [];

  async start(): Promise<void> {
    if (this.child) return;
    const script = `
$ErrorActionPreference = 'Stop'
$word = New-Object -ComObject Word.Application
$word.Visible = $false
$word.DisplayAlerts = 0
[Console]::Out.WriteLine('READY')
[Console]::Out.Flush()
try {
  while ($true) {
    $line = [Console]::In.ReadLine()
    if ($null -eq $line -or $line -eq 'QUIT') { break }
    $parts = $line.Split([char]9)
    if ($parts.Length -lt 2) {
      [Console]::Out.WriteLine('ERR invalid conversion request')
      [Console]::Out.Flush()
      continue
    }
    try {
      $doc = $word.Documents.Open($parts[0])
      $doc.ExportAsFixedFormat($parts[1], 17)
      $doc.Close($false)
      [Console]::Out.WriteLine('OK')
    } catch {
      [Console]::Out.WriteLine(('ERR ' + $_.Exception.Message))
    }
    [Console]::Out.Flush()
  }
} finally {
  $word.Quit()
}
`;
    const ps1 = path.join(os.tmpdir(), `gapmc-word-session-${randomUUID()}.ps1`);
    fs.writeFileSync(ps1, script, "utf8");
    const child = spawn("powershell.exe", ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", ps1], {
      windowsHide: true,
    }) as ChildProcessWithoutNullStreams;
    this.child = child;
    this.stdoutBuf = "";
    child.stdout.on("data", (chunk: Buffer | string) => {
      this.stdoutBuf += String(chunk);
      this.flushLines();
    });
    child.on("exit", () => {
      try {
        fs.unlinkSync(ps1);
      } catch {
        /* ignore */
      }
      if (this.child === child) this.child = null;
      this.rejectWaiters(new Error("Word conversion session ended unexpectedly."));
    });
    await this.readLine(20000, "READY");
  }

  private rejectWaiters(err: Error): void {
    const waiters = this.lineWaiters.splice(0);
    for (const waiter of waiters) {
      clearTimeout(waiter.timer);
      waiter.reject(err);
    }
  }

  private flushLines(): void {
    while (this.lineWaiters.length > 0) {
      const idx = this.stdoutBuf.indexOf("\n");
      if (idx < 0) return;
      const line = this.stdoutBuf.slice(0, idx).replace(/\r$/, "");
      this.stdoutBuf = this.stdoutBuf.slice(idx + 1);
      const waiter = this.lineWaiters.shift();
      if (!waiter) return;
      clearTimeout(waiter.timer);
      if (waiter.expected && line !== waiter.expected) {
        waiter.reject(new Error(line || "Word conversion failed."));
      } else {
        waiter.resolve(line);
      }
    }
  }

  private readLine(timeoutMs: number, expected?: string): Promise<string> {
    const child = this.child;
    if (!child) return Promise.reject(new Error("Word conversion session is not running."));
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.lineWaiters = this.lineWaiters.filter((waiter) => waiter.timer !== timer);
        reject(new Error("Document conversion timed out."));
      }, timeoutMs);
      this.lineWaiters.push({ resolve, reject, timer, expected });
      this.flushLines();
    });
  }

  convert(docxPath: string, pdfPath: string): Promise<void> {
    const runOne = async () => {
      await this.start();
      if (!this.child) throw new Error("Word conversion session is not running.");
      this.child.stdin.write(`${docxPath}\t${pdfPath}\n`);
      const line = await this.readLine(60000);
      if (line !== "OK") throw new Error(line.replace(/^ERR\s*/, "") || "Microsoft Word did not produce a PDF.");
      if (!exists(pdfPath)) throw new Error("Microsoft Word did not produce a PDF.");
    };
    const next = this.queue.then(runOne, runOne);
    this.queue = next.then(
      () => undefined,
      () => undefined,
    );
    return next;
  }

  async close(): Promise<void> {
    const child = this.child;
    if (!child) return;
    try {
      child.stdin.write("QUIT\n");
    } catch {
      /* ignore */
    }
    await new Promise<void>((resolve) => {
      const timer = setTimeout(() => {
        child.kill();
        resolve();
      }, 8000);
      child.on("exit", () => {
        clearTimeout(timer);
        resolve();
      });
    });
    this.child = null;
  }
}

export interface NoticePdfConverter {
  convert(docx: Buffer): Promise<{ pdf: Buffer; engine: string } | null>;
  close(): Promise<void>;
}

export async function createNoticePdfConverter(): Promise<NoticePdfConverter> {
  const word = findWord() ? new WordSession() : null;
  let wordReady = false;
  if (word) {
    try {
      await word.start();
      wordReady = true;
    } catch (e) {
      console.warn("[trader-notice] Word session failed to start", e);
      await word.close().catch(() => undefined);
    }
  }
  return {
    async convert(docx: Buffer) {
      const dir = fs.mkdtempSync(path.join(os.tmpdir(), "gapmc-notice-"));
      const docxPath = path.join(dir, "notice.docx");
      const pdfPath = path.join(dir, "notice.pdf");
      fs.writeFileSync(docxPath, docx);
      try {
        if (findSoffice() && (process.platform !== "win32" || exists(findSoffice()!))) {
          try {
            const out = await convertWithLibreOffice(docxPath, dir);
            return { pdf: fs.readFileSync(out), engine: "libreoffice" };
          } catch (e) {
            console.warn("[trader-notice] LibreOffice conversion failed", e);
          }
        }
        if (word && wordReady) {
          await word.convert(docxPath, pdfPath);
          return { pdf: fs.readFileSync(pdfPath), engine: "word" };
        }
        return null;
      } finally {
        try {
          fs.rmSync(dir, { recursive: true, force: true });
        } catch {
          /* ignore */
        }
      }
    },
    async close() {
      if (word) await word.close();
    },
  };
}

export async function convertDocxToPdf(docx: Buffer): Promise<{ pdf: Buffer; engine: string } | null> {
  const converter = await createNoticePdfConverter();
  try {
    return await converter.convert(docx);
  } finally {
    await converter.close();
  }
}
