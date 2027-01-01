/** The address of the API. */
const API = 'https://api.steadyprint.eu/v1';

/** The longest wait before a retry, in seconds. An answer that asks for more is given to the caller. */
const LONGEST_WAIT = 30;

/** An answer of the API that is not a PDF. */
export class SteadyprintError extends Error {
  /**
   * @param {number} status The HTTP status.
   * @param {string} message What the API said.
   * @param {import('./index.js').Accessibility | null} accessibility What the HTML lacks, for a refused strict render.
   */
  constructor(status, message, accessibility = null) {
    super(`${status}: ${message}`);
    this.name = 'SteadyprintError';
    this.status = status;
    this.accessibility = accessibility;
  }
}

/** Turns HTML into PDF. Keep the key on a server: whoever has it uses your plan. */
export class Steadyprint {
  #key;
  #baseUrl;
  #retries;
  #timeout;

  constructor(key, { baseUrl = API, retries = 2, timeout = 90_000 } = {}) {
    if (!key) throw new TypeError('Steadyprint needs an API key');
    this.#key = key;
    this.#baseUrl = baseUrl.replace(/\/+$/, '');
    this.#retries = retries;
    this.#timeout = timeout;
  }

  async render(html, { variant, version, strict } = {}) {
    return this.#send({ variant, version, strict: strict ? 'true' : undefined }, () => ({
      headers: { 'Content-Type': 'text/html; charset=utf-8' },
      body: html,
    }));
  }

  async renderInvoice(html, xml, { profile = 'en16931', variant } = {}) {
    return this.#send({ invoice: profile, variant }, () => {
      const body = new FormData();
      body.append('html', new Blob([html], { type: 'text/html' }), 'invoice.html');
      body.append('xml', new Blob([xml], { type: 'application/xml' }), 'invoice.xml');
      return { headers: {}, body };
    });
  }

  /** Sends one request, and sends it again when the service is full or the plan's rate is reached. */
  async #send(query, request) {
    const given = Object.entries(query).filter(([, value]) => value !== undefined);
    const parameters = new URLSearchParams(given).toString();
    const url = `${this.#baseUrl}/render${parameters && `?${parameters}`}`;
    for (let attempt = 0; ; attempt++) {
      const { headers, body } = request();
      const answer = await fetch(url, {
        method: 'POST',
        headers: { ...headers, 'X-Api-Key': this.#key },
        body,
        signal: AbortSignal.timeout(this.#timeout),
      });
      const accessibility = readAccessibility(answer.headers);
      if (answer.ok) return { pdf: new Uint8Array(await answer.arrayBuffer()), accessibility };
      const message = readMessage(await answer.text());
      const wait = Number(answer.headers.get('Retry-After') ?? 1);
      const again = (answer.status === 429 || answer.status === 503) && attempt < this.#retries && wait <= LONGEST_WAIT;
      if (!again) throw new SteadyprintError(answer.status, message, accessibility);
      await new Promise((resolve) => setTimeout(resolve, wait * 1000));
    }
  }
}

/** The sentence in a refusal: the service answers with it as it is, the gateway before it as `{"message": ...}`. */
function readMessage(body) {
  try {
    const message = JSON.parse(body)?.message;
    return typeof message === 'string' ? message : body;
  } catch {
    return body;
  }
}

/** Reads `X-Accessibility` and `X-Accessibility-Findings`, as in `alt=3 (2, 5, 9); tables=1 (4)`. */
function readAccessibility(headers) {
  const verdict = headers.get('X-Accessibility');
  if (!verdict) return null;
  const findings = [...(headers.get('X-Accessibility-Findings') ?? '').matchAll(/([a-z]+)=(\d+)(?: \(([^)]*)\))?/g)];
  return {
    verdict,
    findings: findings.map(([, check, count, places = '']) => ({
      check,
      count: Number(count),
      places: (places.match(/\d+/g) ?? []).map(Number),
    })),
  };
}
