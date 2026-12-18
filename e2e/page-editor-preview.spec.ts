/*
Copyright (c) 2026 Nauel Gómez Gamero
Licensed under the Business Source License 1.1
*/

/**
 * The live preview beside the page editor (spec live-preview R10–R14).
 *
 * The preview iframe paints the consumer's real Layout, so these tests need a real build of the
 * playground, like the `POST /cms/preview` route they sit on top of.
 */

import type { APIRequestContext, Locator, Page } from '@playwright/test';
import { test, expect } from './fixtures/coverage';

const TEST_EMAIL = 'owner@example.com';
const TEST_PASSWORD = 'password123';

/**
 * Logs in through the CMS login screen (the first login on a fresh store creates the owner).
 *
 * @param page - The Playwright page.
 */
async function login(page: Page): Promise<void> {
  await page.goto('/cms');
  await page.locator('#cms-auth-forms').waitFor({ state: 'visible', timeout: 15_000 });
  await page.locator('#cms-email-input').fill(TEST_EMAIL);
  await page.locator('#cms-password-input').fill(TEST_PASSWORD);
  await page.locator('#cms-login-btn').click();
  await page.locator('#admin-content').waitFor({ state: 'visible', timeout: 20_000 });
}

/**
 * Creates a draft page with one Hero block through the API, using the session of the logged-in
 * browser page.
 *
 * @param page - A Playwright page with an authenticated panel session.
 * @param request - Playwright's API request context.
 * @param title - The page title, unique per test.
 * @param subtitle - The Hero subtitle, used as a marker inside the preview.
 */
async function createHeroPage(
  page: Page,
  request: APIRequestContext,
  title: string,
  subtitle: string,
): Promise<void> {
  const token = await page.evaluate(
    () => (window as unknown as { getCmsToken?: () => string }).getCmsToken?.() ?? '',
  );
  const response = await request.post('/cms/api/pages', {
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    data: {
      locale: 'es',
      title,
      slug: `/preview-editor-${Date.now()}`,
      status: 'draft',
      blocks: [{ type: 'Hero', props: { title: 'Preview editor title', subtitle } }],
    },
  });
  expect(response.ok(), `create page: ${response.status()}`).toBeTruthy();
}

/**
 * Opens the editor of the page with the given title from the pages table.
 *
 * @param page - The Playwright page, logged in.
 * @param title - The title of the page to open.
 * @returns The editor dialog.
 */
async function openPageEditor(page: Page, title: string): Promise<Locator> {
  await page.goto('/cms/pages');
  await page.locator('#admin-content').waitFor({ state: 'visible', timeout: 20_000 });
  const row = page.locator('#cms-pages-tbody tr', { hasText: title });
  await row.locator('.cms-page-edit').click();
  const modal = page.locator('#page-detail-modal');
  await modal.waitFor({ state: 'visible', timeout: 10_000 });
  return modal;
}

/**
 * Types a new subtitle into the (open) Hero block of the editor.
 *
 * @param page - The Playwright page with the editor open.
 * @param value - The new subtitle.
 */
async function setHeroSubtitle(page: Page, value: string): Promise<void> {
  const blockItem = page.locator('#page-detail-blocks-list .cms-block-item').first();
  const body = blockItem.locator('.cms-block-item-body');
  if (!(await body.isVisible())) await blockItem.locator('.cms-block-item-toggle').click();
  await body.locator('[data-prop="subtitle"]').fill(value);
}

test.describe('Page editor live preview', () => {
  test('opens on the Blocks tab and previews the page', async ({ page, request }) => {
    await login(page);
    const title = `Preview open ${Date.now()}`;
    await createHeroPage(page, request, title, 'saved-subtitle-marker');
    await openPageEditor(page, title);

    await expect(page.locator('#page-detail-tab-blocks')).toHaveAttribute('aria-selected', 'true');
    await expect(page.locator('#page-detail-panel-blocks')).toBeVisible();

    const frame = page.frameLocator('#page-detail-preview-frame');
    await expect(frame.getByText('saved-subtitle-marker')).toBeVisible({ timeout: 10_000 });
  });

  test('reflects unsaved edits, and its links do not navigate', async ({ page, request }) => {
    await login(page);
    const title = `Preview edit ${Date.now()}`;
    await createHeroPage(page, request, title, 'before-edit-marker');
    await openPageEditor(page, title);

    const frame = page.frameLocator('#page-detail-preview-frame');
    await expect(frame.getByText('before-edit-marker')).toBeVisible({ timeout: 10_000 });

    await setHeroSubtitle(page, 'after-edit-marker');
    await expect(frame.getByText('after-edit-marker')).toBeVisible({ timeout: 10_000 });

    // Links are inert from the first byte, not only once the panel's listener is attached on load.
    await expect(frame.locator('head > base[target="_blank"]')).toHaveCount(1);

    // The playground Layout always renders its language switcher as links.
    await frame.locator('a[href]').first().click();
    await page.waitForTimeout(500);
    const src = await page
      .locator('#page-detail-preview-frame')
      .evaluate((element) => (element as HTMLIFrameElement).contentWindow?.location.href);
    expect(src).toBe('about:srcdoc');
    await expect(frame.getByText('after-edit-marker')).toBeVisible();
  });

  test('keeps the last good preview and warns when a render fails', async ({ page, request }) => {
    await login(page);
    const title = `Preview error ${Date.now()}`;
    await createHeroPage(page, request, title, 'last-good-marker');
    await openPageEditor(page, title);

    const frame = page.frameLocator('#page-detail-preview-frame');
    await expect(frame.getByText('last-good-marker')).toBeVisible({ timeout: 10_000 });
    await expect(page.locator('#page-detail-preview-error')).toBeHidden();

    await page.route('**/cms/preview', (route) => route.fulfill({ status: 500, body: '' }));
    await setHeroSubtitle(page, 'never-rendered-marker');

    await expect(page.locator('#page-detail-preview-error')).toBeVisible({ timeout: 10_000 });
    await expect(frame.getByText('last-good-marker')).toBeVisible();

    await page.unroute('**/cms/preview');
    await setHeroSubtitle(page, 'recovered-marker');
    await expect(frame.getByText('recovered-marker')).toBeVisible({ timeout: 10_000 });
    await expect(page.locator('#page-detail-preview-error')).toBeHidden();
  });

  test('keeps the reader where they were across a re-render', async ({ page, request }) => {
    await login(page);
    const title = `Preview scroll ${Date.now()}`;
    // Enough Hero blocks to make the preview scroll.
    const token = await page.evaluate(
      () => (window as unknown as { getCmsToken?: () => string }).getCmsToken?.() ?? '',
    );
    const blocks = Array.from({ length: 8 }, (_, index) => ({
      type: 'Hero',
      props: { title: `Scroll block ${index}`, subtitle: index === 0 ? 'scroll-before' : '' },
    }));
    const created = await request.post('/cms/api/pages', {
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      data: { locale: 'es', title, slug: `/preview-scroll-${Date.now()}`, status: 'draft', blocks },
    });
    expect(created.ok()).toBeTruthy();
    await openPageEditor(page, title);

    const frame = page.frameLocator('#page-detail-preview-frame');
    await expect(frame.getByText('scroll-before')).toBeVisible({ timeout: 10_000 });
    const iframe = page.locator('#page-detail-preview-frame');
    await iframe.evaluate((element) =>
      (element as HTMLIFrameElement).contentWindow?.scrollTo(0, 900),
    );
    const before = await iframe.evaluate(
      (element) => (element as HTMLIFrameElement).contentWindow?.scrollY ?? 0,
    );
    expect(before).toBeGreaterThan(0);

    await setHeroSubtitle(page, 'scroll-after');
    await expect(frame.getByText('scroll-after')).toBeAttached({ timeout: 10_000 });
    await expect
      .poll(() =>
        iframe.evaluate((element) => (element as HTMLIFrameElement).contentWindow?.scrollY ?? 0),
      )
      .toBe(before);
  });

  test('renders at the width of the chosen device', async ({ page, request }) => {
    await login(page);
    const title = `Preview device ${Date.now()}`;
    await createHeroPage(page, request, title, 'device-marker');
    await openPageEditor(page, title);

    const iframe = page.locator('#page-detail-preview-frame');
    await page.locator('[data-preview-device="tablet"]').click();
    await expect(page.locator('[data-preview-device="tablet"]')).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await expect
      .poll(() => iframe.evaluate((element) => (element as HTMLElement).offsetWidth))
      .toBe(768);

    await page.locator('[data-preview-device="mobile"]').click();
    await expect
      .poll(() => iframe.evaluate((element) => (element as HTMLElement).offsetWidth))
      .toBe(375);

    await page.locator('[data-preview-device="desktop"]').click();
    await expect
      .poll(() => iframe.evaluate((element) => (element as HTMLElement).offsetWidth))
      .toBeGreaterThanOrEqual(1280);
  });
});

test.describe('Page editor live preview — narrow screens', () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test('shows the preview full-size and the editor as a slide-in panel', async ({
    page,
    request,
  }) => {
    await login(page);
    const title = `Preview narrow ${Date.now()}`;
    await createHeroPage(page, request, title, 'narrow-marker');
    await openPageEditor(page, title);

    const frame = page.frameLocator('#page-detail-preview-frame');
    const editPanel = page.locator('#page-detail-edit-col');
    const toggle = page.locator('#page-detail-edit-toggle');

    // The preview fills the modal body and renders at the screen width: it already is the phone.
    await expect(frame.getByText('narrow-marker')).toBeVisible({ timeout: 10_000 });
    await expect(page.locator('#page-detail-preview-devices')).toBeHidden();
    const widths = await page.locator('#page-detail-preview-stage').evaluate((stage) => ({
      stage: stage.clientWidth,
      frame: (stage.querySelector('iframe') as HTMLElement).offsetWidth,
    }));
    expect(widths.frame).toBe(widths.stage);

    // The editor is a panel the button opens and closes.
    await expect(editPanel).toBeHidden();
    await expect(toggle).toHaveAttribute('aria-expanded', 'false');
    await toggle.click();
    await expect(editPanel).toBeVisible();
    await expect(toggle).toHaveAttribute('aria-expanded', 'true');

    await setHeroSubtitle(page, 'narrow-edit-marker');
    await toggle.click();
    await expect(editPanel).toBeHidden();
    await expect(frame.getByText('narrow-edit-marker')).toBeVisible({ timeout: 10_000 });
  });
});
