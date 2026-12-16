/*
Copyright (c) 2026 Nauel Gómez Gamero
Licensed under the Business Source License 1.1
*/

/**
 * `POST /cms/preview` — the live-preview render route (spec live-preview R2–R7, ADR-0043).
 *
 * The route renders the editor's UNSAVED state with the consumer's real Layout and blocks, so it
 * can only be exercised against a real build of the playground: node:test cannot load the
 * `astro-blocks-runtime` alias.
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { APIRequestContext } from '@playwright/test';
import { test, expect } from './fixtures/coverage';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const E2E_DATA_DIR = path.join(__dirname, '..', '.e2e-data', 'data');

const TEST_EMAIL = 'owner@example.com';
const TEST_PASSWORD = 'password123';

/**
 * Logs in through the API (the first login on a fresh store creates the owner) and returns the
 * bearer token.
 *
 * @param request - Playwright's API request context.
 * @returns The session token.
 */
async function getToken(request: APIRequestContext): Promise<string> {
  const response = await request.post('/cms/api/auth/login', {
    headers: { 'Content-Type': 'application/json' },
    data: { email: TEST_EMAIL, password: TEST_PASSWORD },
  });
  expect(
    response.ok(),
    `login must succeed: ${response.status()} ${await response.text()}`,
  ).toBeTruthy();
  const body = (await response.json()) as { token: string };
  return body.token;
}

/**
 * Builds a page-preview body with a single Hero block.
 *
 * @param subtitle - The Hero subtitle, used as the marker to find in the rendered HTML.
 * @returns The JSON body for `POST /cms/preview`.
 */
function heroPreview(subtitle: string): Record<string, unknown> {
  return {
    kind: 'page',
    locale: 'es',
    page: {
      title: 'Preview test',
      slug: '/preview-test',
      blocks: [{ type: 'Hero', props: { title: 'Preview title', subtitle } }],
    },
  };
}

/**
 * Snapshot of the page store, to prove a preview writes nothing (R6).
 *
 * @returns The raw `pages.json`, or `null` when the store has no pages file yet.
 */
function readPagesStore(): string | null {
  const file = path.join(E2E_DATA_DIR, 'pages.json');
  return fs.existsSync(file) ? fs.readFileSync(file, 'utf-8') : null;
}

test.describe('POST /cms/preview', () => {
  test('refuses any other method', async ({ request }) => {
    const response = await request.get('/cms/preview');
    expect(response.status()).toBe(405);
  });

  test('refuses an unauthenticated request without leaking a render', async ({ request }) => {
    const response = await request.post('/cms/preview', {
      headers: { 'Content-Type': 'application/json' },
      data: heroPreview('unauthenticated-marker'),
    });
    expect(response.status()).toBe(401);
    expect(await response.text()).toBe('');
  });

  test('rejects an oversized body and a malformed body', async ({ request }) => {
    const token = await getToken(request);
    const headers = { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' };

    const oversized = await request.post('/cms/preview', {
      headers,
      data: heroPreview('x'.repeat(1024 * 1024 + 1)),
    });
    expect(oversized.status()).toBe(413);

    const malformed = await request.post('/cms/preview', {
      headers,
      data: { kind: 'page', locale: 'es', page: { blocks: 'not-an-array' } },
    });
    expect(malformed.status()).toBe(400);
  });

  test('refuses a body that is not sent as JSON', async ({ request }) => {
    const token = await getToken(request);
    // Not text/plain: Astro's origin check already 403s the form-like types before the route.
    const response = await request.post('/cms/preview', {
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/xml' },
      data: JSON.stringify(heroPreview('text-plain-marker')),
    });
    expect(response.status()).toBe(400);
    expect(await response.text()).toBe('');
  });

  test('renders the unsaved payload through the real Layout, uncached and without side effects', async ({
    request,
  }) => {
    const token = await getToken(request);
    const before = readPagesStore();

    const response = await request.post('/cms/preview', {
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      data: heroPreview('unsaved-subtitle-marker'),
    });

    expect(response.status()).toBe(200);
    const html = await response.text();
    expect(html).toContain('unsaved-subtitle-marker');
    // The consumer's Layout wraps it: the playground's site header is there.
    expect(html).toContain('AstroBlocks Playground');
    expect(response.headers()['cache-control']).toBe('no-store');
    expect(response.headers()['set-cookie'] ?? '').not.toContain('astroblocks-locale');
    expect(readPagesStore()).toBe(before);
  });

  test('renders an unknown block type as a fallback instead of failing', async ({ request }) => {
    const token = await getToken(request);
    const response = await request.post('/cms/preview', {
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      data: {
        kind: 'page',
        locale: 'es',
        page: { blocks: [{ type: 'NotRegistered', props: {} }] },
      },
    });

    expect(response.status()).toBe(200);
    expect(await response.text()).toContain('NotRegistered');
  });
});

test.describe('POST /cms/preview — global blocks', () => {
  /**
   * Sends an authenticated JSON request to the CMS API and asserts it succeeded.
   *
   * @param request - Playwright's API request context.
   * @param token - The bearer token.
   * @param method - The HTTP method.
   * @param url - The API path.
   * @param data - The JSON body.
   * @returns The parsed JSON response.
   */
  async function api(
    request: APIRequestContext,
    token: string,
    method: 'POST' | 'PUT',
    url: string,
    data: Record<string, unknown>,
  ): Promise<Record<string, unknown>> {
    const response = await request.fetch(url, {
      method,
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      data,
    });
    expect(
      response.ok(),
      `${method} ${url}: ${response.status()} ${await response.text()}`,
    ).toBeTruthy();
    return (await response.json()) as Record<string, unknown>;
  }

  test('replaces only the edited global block, on a draft page of choice', async ({ request }) => {
    const token = await getToken(request);
    const draft = await api(request, token, 'POST', '/cms/api/pages', {
      locale: 'es',
      title: 'Borrador global',
      slug: '/borrador-global',
      status: 'draft',
      blocks: [{ type: 'Hero', props: { title: 'draft-page-marker' } }],
    });
    await api(request, token, 'PUT', '/cms/api/global-blocks/footer-extra', {
      locale: 'es',
      props: { copyright: 'saved-footer-marker' },
    });

    const response = await request.post('/cms/preview', {
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      data: {
        kind: 'global-block',
        locale: 'es',
        slug: 'header-cta',
        props: { siteTitle: 'Site', ctaLabel: 'unsaved-cta-marker' },
        pageId: draft.id,
      },
    });

    expect(response.status()).toBe(200);
    const html = await response.text();
    expect(html).toContain('unsaved-cta-marker');
    expect(html).toContain('saved-footer-marker');
    expect(html).toContain('draft-page-marker');
    expect(response.headers()['cache-control']).toBe('no-store');
  });

  test('refuses an unknown page', async ({ request }) => {
    const token = await getToken(request);
    const response = await request.post('/cms/preview', {
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      data: {
        kind: 'global-block',
        locale: 'es',
        slug: 'header-cta',
        props: {},
        pageId: 'no-such-page',
      },
    });
    expect(response.status()).toBe(404);
  });

  test('renders every global block in the previewed locale, not the URL one', async ({
    request,
  }) => {
    const token = await getToken(request);
    const languages = await request.get('/cms/api/languages', {
      headers: { Authorization: `Bearer ${token}` },
    });
    const { languages: list } = (await languages.json()) as { languages: Array<{ code: string }> };
    if (!list.some((language) => language.code === 'en')) {
      await api(request, token, 'POST', '/cms/api/languages', {
        code: 'en',
        label: 'English',
        enabled: true,
      });
    }
    await api(request, token, 'PUT', '/cms/api/global-blocks/footer-extra', {
      locale: 'es',
      props: { copyright: 'footer-es-marker' },
    });
    await api(request, token, 'PUT', '/cms/api/global-blocks/footer-extra', {
      locale: 'en',
      props: { copyright: 'footer-en-marker' },
    });

    const response = await request.post('/cms/preview', {
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      data: {
        kind: 'global-block',
        locale: 'en',
        slug: 'header-cta',
        props: { ctaLabel: 'en-cta-marker' },
      },
    });

    expect(response.status()).toBe(200);
    const html = await response.text();
    expect(html).toContain('en-cta-marker');
    expect(html).toContain('footer-en-marker');
    expect(html).not.toContain('footer-es-marker');
  });

  test("hosts on the locale's own home, never on a page with no slug in that locale", async ({
    request,
  }) => {
    const token = await getToken(request);
    const languages = await request.get('/cms/api/languages', {
      headers: { Authorization: `Bearer ${token}` },
    });
    const { languages: list } = (await languages.json()) as { languages: Array<{ code: string }> };
    if (!list.some((language) => language.code === 'en')) {
      await api(request, token, 'POST', '/cms/api/languages', {
        code: 'en',
        label: 'English',
        enabled: true,
      });
    }
    // Stored first, and with a Spanish slug only: in English it has no slug at all.
    await api(request, token, 'POST', '/cms/api/pages', {
      locale: 'es',
      title: 'Solo en español',
      slug: `/solo-es-${Date.now()}`,
      status: 'draft',
      blocks: [{ type: 'Hero', props: { title: 'es-only-page-marker' } }],
    });
    await api(request, token, 'POST', '/cms/api/pages', {
      locale: 'en',
      title: 'English home',
      slug: '/',
      status: 'draft',
      blocks: [{ type: 'Hero', props: { title: 'en-home-marker' } }],
    });

    const response = await request.post('/cms/preview', {
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      data: { kind: 'global-block', locale: 'en', slug: 'header-cta', props: {} },
    });

    expect(response.status()).toBe(200);
    const html = await response.text();
    expect(html).toContain('en-home-marker');
    expect(html).not.toContain('es-only-page-marker');
  });
});
