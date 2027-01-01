export type Variant =
  | 'a-1a' | 'a-1b' | 'a-2a' | 'a-2b' | 'a-2u' | 'a-3a' | 'a-3b' | 'a-3u' | 'a-4' | 'a-4e' | 'a-4f'
  | 'ua-1' | 'ua-2';
export type Version = '1.4' | '1.5' | '1.6' | '1.7' | '2.0';
export type Profile = 'minimum' | 'basic-wl' | 'basic' | 'en16931' | 'extended' | 'xrechnung';

/** One thing the HTML lacks for an accessible PDF. */
export interface Finding {
  /** `language`, `title`, `alt`, `headings`, `tables` or `links`. */
  check: string;
  /** How many were found. */
  count: number;
  /** Which ones, counted from 1 among their kind; at most 20. Empty when it is about the whole document. */
  places: number[];
}

/** What the HTML lacks for an accessible PDF. */
export interface Accessibility {
  /** `failed`: PDF/UA requires it. `check`: valid, but a reader misses something. `passed`: nothing was found. */
  verdict: 'passed' | 'check' | 'failed';
  findings: Finding[];
}

export interface Result {
  pdf: Uint8Array;
  /** Only for the variants `ua-1` and `ua-2`. */
  accessibility: Accessibility | null;
}

export interface ClientOptions {
  baseUrl?: string;
  /** How many times a 429 or 503 is sent again. 2 unless you say otherwise. */
  retries?: number;
  /** The longest one request may take, in milliseconds. 90 000 unless you say otherwise. */
  timeout?: number;
}

export interface RenderOptions {
  /** A standard to follow. Not together with `version`. */
  variant?: Variant;
  /** The version of an ordinary PDF. */
  version?: Version;
  /** With `ua-1` or `ua-2`: fail with status 422 when the HTML lacks what PDF/UA requires. */
  strict?: boolean;
}

export interface InvoiceOptions {
  /** The profile the XML is written in. `en16931` unless you say otherwise. */
  profile?: Profile;
  variant?: 'a-3a' | 'a-3b' | 'a-3u';
}

/** An answer of the API that is not a PDF. */
export class SteadyprintError extends Error {
  readonly status: number;
  readonly accessibility: Accessibility | null;
  constructor(status: number, message: string, accessibility?: Accessibility | null);
}

/** Turns HTML into PDF. Keep the key on a server: whoever has it uses your plan. */
export class Steadyprint {
  constructor(key: string, options?: ClientOptions);
  /** Turns an HTML document, with its styles and images in it, into a PDF. */
  render(html: string | Uint8Array, options?: RenderOptions): Promise<Result>;
  /** Makes a Factur-X, ZUGFeRD or XRechnung file. The XML is carried as it is, and not checked. */
  renderInvoice(html: string | Uint8Array, xml: string | Uint8Array, options?: InvoiceOptions): Promise<Result>;
}
