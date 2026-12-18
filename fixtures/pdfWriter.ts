// A small PDF writer for files with pictures in them (the dummy, F3, and the approval PDF, F5):
// objects numbered as they are reserved, written in any order, with binary streams such as JPEGs
// kept as bytes. Text is limited to what the PDF's built-in fonts can show.

/** Text as a PDF string for the built-in fonts: Latin-1, with brackets and backslashes escaped. */
export const pdfText = (text: string) => `(${text.replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/[–—]/g, "-").replace(/…/g, "...").replace(/[^\x20-\x7e\xa0-\xff]/g, "?").replace(/[\\()]/g, m => `\\${m}`)})`;

export class PdfWriter {
  private parts: (string | Uint8Array)[] = [];
  private offsets: number[] = [];
  private length = 0;
  private count = 0;

  constructor() { this.write("%PDF-1.4\n%âãÏÓ\n"); }

  private write(part: string | Uint8Array) { this.parts.push(part); this.length += part.length; }

  /** A number for an object that will be written later. */
  reserve(): number { return ++this.count; }

  /** Writes an object, and its stream if it has one. Returns its number. */
  object(id: number, body: string, stream?: Uint8Array | string): number {
    this.offsets[id] = this.length;
    this.write(`${id} 0 obj\n${body}`);
    if (stream !== undefined) { this.write("\nstream\n"); this.write(stream); this.write("\nendstream"); }
    this.write("\nendobj\n");
    return id;
  }

  /** Reserves and writes an object at once. */
  add(body: string, stream?: Uint8Array | string): number { return this.object(this.reserve(), body, stream); }

  /** A JPEG as an image object. */
  jpeg(image: { jpeg: Uint8Array; width: number; height: number }): number {
    return this.add(`<< /Type /XObject /Subtype /Image /Width ${image.width} /Height ${image.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${image.jpeg.length} >>`, image.jpeg);
  }

  /** The finished file, with its cross-reference table and trailer. */
  finish(catalog: number, info: number): Uint8Array {
    const xref = this.length;
    this.write(`xref\n0 ${this.count + 1}\n0000000000 65535 f \n${Array.from({ length: this.count }, (_, i) => `${String(this.offsets[i + 1]).padStart(10, "0")} 00000 n \n`).join("")}`);
    this.write(`trailer\n<< /Size ${this.count + 1} /Root ${catalog} 0 R /Info ${info} 0 R >>\nstartxref\n${xref}\n%%EOF\n`);
    const out = new Uint8Array(this.length);
    let at = 0;
    for (const part of this.parts) {
      if (typeof part === "string") { for (let i = 0; i < part.length; i++) out[at + i] = part.charCodeAt(i) & 0xff; at += part.length; }
      else { out.set(part, at); at += part.length; }
    }
    return out;
  }
}
