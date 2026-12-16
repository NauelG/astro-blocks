/*
Copyright (c) 2026 Nauel Gómez Gamero
Licensed under the Business Source License 1.1
*/

/**
 * The live preview beside the global-block editor (spec live-preview R15): a real page of the site,
 * with the edited global block replaced by its unsaved props.
 */

import type { APIRequestContext, Page } from '@playwright/test';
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
 * Creates a draft page with one Hero block, using the session of the logged-in browser page.
 *
 * @param page - A Playwright page with an authenticated panel session.
 * @param request - Playwright's API request context.
 * @param title - The page title, unique per test; also rendered as the Hero title.
 */
async function createDraftPage(
  page: Page,
  request: APIRequestContext,
  title: string,
): Promise<void> {
  const token = await page.evaluate(
    () => (window as unknown as { getCmsToken?: () => string }).getCmsToken?.() ?? '',
  );
  const response = await request.post('/cms/api/pages', {
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    data: {
      locale: 'es',
      title,
      slug: `/gb-preview-${Date.now()}`,
      status: 'draft',
      blocks: [{ type: 'Hero', props: { title } }],
    },
  });
  expect(response.ok(), `create page: ${response.status()}`).toBeTruthy();
}

/**
 * Opens the editor of the `header-cta` global block.
 *
 * @param page - The Playwright page, logged in.
 */
async function openHeaderEditor(page: Page): Promise<void> {
  await page.goto('/cms/global-blocks');
  await page.locator('#admin-content').waitFor({ state: 'visible', timeout: 20_000 });
  await page.locator('.cms-global-block-edit[data-slug="header-cta"]').click();
  await page.locator('#global-block-detail-modal').waitFor({ state: 'visible', timeout: 10_000 });
  await page.locator('#global-block-form-container [data-prop="ctaLabel"]').waitFor();
}

test.describe('Global-block editor live preview', () => {
  test('previews unsaved props on the home, then on a page of choice', async ({
    page,
    request,
  }) => {
    await login(page);
    const pageTitle = `gb-host-page-${Date.now()}`;
    await createDraftPage(page, request, pageTitle);
    await openHeaderEditor(page);

    const frame = page.frameLocator('#global-block-preview-frame');
    const pageSelect = page.locator('#global-block-preview-page');

    // Home by default.
    await expect(pageSelect).toHaveValue('');
    await page.locator('#global-block-form-container [data-prop="ctaLabel"]').fill('gb-cta-marker');
    await expect(frame.getByText('gb-cta-marker')).toBeVisible({ timeout: 10_000 });

    // "Show on" another page: that page, still with the unsaved header. The panel replaces the
    // native <select> with its own menu, so pick through that.
    const shell = page.locator('.cms-select', { has: pageSelect });
    await shell.locator('.cms-select-trigger').click();
    await shell.locator('.cms-select-option', { hasText: pageTitle }).click();
    await expect(pageSelect).not.toHaveValue('');
    await expect(frame.getByText(pageTitle)).toBeVisible({ timeout: 10_000 });
    await expect(frame.getByText('gb-cta-marker')).toBeVisible();
  });

  test('says so when the page list fails, and still previews on the home', async ({ page }) => {
    await login(page);
    await page.route('**/cms/api/pages?**', (route) =>
      route.fulfill({
        status: 500,
        contentType: 'application/json',
        body: JSON.stringify({ error: 'pages-list-failure-marker' }),
      }),
    );
    await openHeaderEditor(page);

    await expect(
      page.locator('#cms-toast-region .cms-toast-message', {
        hasText: 'pages-list-failure-marker',
      }),
    ).toBeVisible({ timeout: 10_000 });
    await expect(page.locator('#global-block-preview-page option')).toHaveCount(1);

    await page.locator('#global-block-form-container [data-prop="ctaLabel"]').fill('gb-home-only');
    await expect(
      page.frameLocator('#global-block-preview-frame').getByText('gb-home-only'),
    ).toBeVisible({ timeout: 10_000 });
  });

  test('saving is unaffected by the preview', async ({ page }) => {
    await login(page);
    await openHeaderEditor(page);

    const marker = `gb-saved-${Date.now()}`;
    await page.locator('#global-block-form-container [data-prop="ctaLabel"]').fill(marker);

    const put = page.waitForResponse(
      (response) =>
        response.url().includes('/cms/api/global-blocks/header-cta') &&
        response.request().method() === 'PUT',
    );
    await page.locator('#global-block-submit-btn').click();
    expect((await put).status()).toBe(200);
    await page.locator('#global-block-detail-modal').waitFor({ state: 'hidden', timeout: 10_000 });

    await openHeaderEditor(page);
    await expect(page.locator('#global-block-form-container [data-prop="ctaLabel"]')).toHaveValue(
      marker,
    );
  });
});
