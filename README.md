# Steadyprint for JavaScript

The JavaScript client for [Steadyprint](https://steadyprint.eu), an API that turns HTML into PDF: ordinary PDF,
PDF/A for archives, PDF/UA for accessibility, and Factur-X, ZUGFeRD and XRechnung e-invoices. It has no
dependencies.

**Not on npm yet.** When it is, this installs it:

```
npm install steadyprint
```

You need a key from the [developer portal](https://developers.steadyprint.eu). Keep it on a server: whoever has it
uses your plan.

## HTML to PDF

Node.js 18 or newer. TypeScript types are included.

```js
import { writeFile } from 'node:fs/promises';
import { Steadyprint } from 'steadyprint';

const steadyprint = new Steadyprint(process.env.STEADYPRINT_KEY);

const { pdf } = await steadyprint.render('<h1>Hello</h1>', { variant: 'a-2b' });
await writeFile('hello.pdf', pdf);
```

## An e-invoice: Factur-X, ZUGFeRD or XRechnung

```js
const { pdf } = await steadyprint.renderInvoice(html, xml, { profile: 'en16931' });
```

## An accessible PDF

```js
const { pdf, accessibility } = await steadyprint.render(html, { variant: 'ua-1' });
// { verdict: 'failed', findings: [{ check: 'alt', count: 3, places: [2, 5, 9] }] }
```

With `strict: true`, a document that lacks what PDF/UA requires is an error and not a PDF:

```js
import { SteadyprintError } from 'steadyprint';

try {
  await steadyprint.render(html, { variant: 'ua-1', strict: true });
} catch (error) {
  if (error instanceof SteadyprintError) console.error(error.status, error.accessibility);
}
```


## Good to know

- Images, fonts and styles must be inside the HTML. The service fetches nothing.
- `variant` is a PDF/A or PDF/UA standard, such as `a-2b` or `ua-1`; `version` is for an ordinary PDF. Use one of them.
- The XML of an invoice is carried as it is, and not checked. Its profile is `en16931` unless you name another.
- A 429 or 503 is sent again, twice unless you say otherwise.

[Getting started](https://steadyprint.eu/getting-started/) · [E-invoices](https://steadyprint.eu/factur-x-zugferd/) ·
[Accessible PDF](https://steadyprint.eu/accessible-pdf/)

## Licence

[MIT](LICENSE)
