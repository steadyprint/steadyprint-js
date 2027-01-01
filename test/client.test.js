import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { test } from 'node:test';

import { Steadyprint, SteadyprintError } from '../src/index.js';

/** Runs `use` with a client of a server that gives `answers` in turn, and returns the requests it got. */
async function against(answers, use, options = {}) {
  const requests = [];
  const server = createServer(async (request, response) => {
    const chunks = [];
    for await (const chunk of request) chunks.push(chunk);
    requests.push({ url: request.url, headers: request.headers, body: Buffer.concat(chunks).toString() });
    const [status, headers, body] = answers[Math.min(requests.length, answers.length) - 1];
    response.writeHead(status, headers).end(body);
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  try {
    await use(new Steadyprint('key', { baseUrl: `http://127.0.0.1:${server.address().port}/v1/`, ...options }));
  } finally {
    server.close();
  }
  return requests;
}

const PDF = [200, {}, '%PDF-1.7'];

test('sends the HTML with the key, and gives the PDF', async () => {
  const [request] = await against([PDF], async (client) => {
    const { pdf, accessibility } = await client.render('<p>Blåbær</p>', { variant: 'a-2b' });
    assert.equal(Buffer.from(pdf).toString(), '%PDF-1.7');
    assert.equal(accessibility, null);
  });
  assert.equal(request.url, '/v1/render?variant=a-2b');
  assert.equal(request.headers['x-api-key'], 'key');
  assert.equal(request.body, '<p>Blåbær</p>');
});

test('sends an invoice as two parts', async () => {
  const [request] = await against([PDF], (client) => client.renderInvoice('<p>1</p>', '<x/>', { profile: 'xrechnung' }));
  assert.equal(request.url, '/v1/render?invoice=xrechnung');
  assert.match(request.body, /name="html"[\s\S]*<p>1<\/p>[\s\S]*name="xml"[\s\S]*<x\/>/);
});

test('reads what the HTML lacks', async () => {
  const headers = { 'X-Accessibility': 'failed', 'X-Accessibility-Findings': 'language=1; alt=30 (2, 5, ...)' };
  await against([[200, headers, '%PDF']], async (client) => {
    assert.deepEqual((await client.render('', { variant: 'ua-1' })).accessibility, {
      verdict: 'failed',
      findings: [{ check: 'language', count: 1, places: [] }, { check: 'alt', count: 30, places: [2, 5] }],
    });
  });
});

test('a refusal is an error with the status and the findings', async () => {
  const headers = { 'X-Accessibility': 'failed', 'X-Accessibility-Findings': 'title=1' };
  const requests = await against([[422, headers, 'lacks a title']], (client) =>
    assert.rejects(client.render('', { variant: 'ua-1', strict: true }), (error) => {
      assert.ok(error instanceof SteadyprintError);
      assert.equal(error.status, 422);
      assert.match(error.message, /lacks a title/);
      assert.equal(error.accessibility.findings[0].check, 'title');
      return true;
    }));
  assert.equal(requests.length, 1);
  assert.equal(requests[0].url, '/v1/render?variant=ua-1&strict=true');
});

test('a refusal of the gateway is its sentence, without the JSON around it', async () => {
  const sentence = 'Access denied due to invalid subscription key.';
  await against([[401, {}, JSON.stringify({ statusCode: 401, message: sentence })]], (client) =>
    assert.rejects(client.render(''), { status: 401, message: `401: ${sentence}` }));
  for (const body of ['', 'null', '[1]', '{"message": 1}', '{']) {
    await against([[400, {}, body]], (client) => assert.rejects(client.render(''), { message: `400: ${body}` }));
  }
});

test('sends again when the service is full, and gives up after the retries', async () => {
  const full = [503, { 'Retry-After': '0' }, 'full'];
  assert.equal((await against([full, full, PDF], (client) => client.render(''))).length, 3);
  const requests = await against([full], (client) => assert.rejects(client.render(''), { status: 503 }), { retries: 1 });
  assert.equal(requests.length, 2);
});

test('does not wait for long', async () => {
  const later = [429, { 'Retry-After': '3600' }, 'later'];
  assert.equal((await against([later], (client) => assert.rejects(client.render(''), { status: 429 }))).length, 1);
});

/** Against a real service, when `STEADYPRINT_URL` names one. */
test('the service takes what the client sends', { skip: !process.env.STEADYPRINT_URL }, async () => {
  const client = new Steadyprint(process.env.STEADYPRINT_KEY ?? 'none', { baseUrl: process.env.STEADYPRINT_URL });
  const html = '<html lang="en"><title>T</title><h1>T</h1><img src="a.png"></html>';
  const starts = (pdf) => Buffer.from(pdf.subarray(0, 5)).toString();
  assert.equal(starts((await client.render(html)).pdf), '%PDF-');
  const { accessibility } = await client.render(html, { variant: 'ua-1' });
  assert.deepEqual(accessibility, { verdict: 'failed', findings: [{ check: 'alt', count: 1, places: [1] }] });
  await assert.rejects(client.render(html, { variant: 'ua-1', strict: true }), { status: 422 });
  assert.equal(starts((await client.renderInvoice(html, '<rsm:CrossIndustryInvoice/>')).pdf), '%PDF-');
});
