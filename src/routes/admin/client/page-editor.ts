/*
Copyright (c) 2026 Nauel Gómez Gamero
Licensed under the Business Source License 1.1
*/

import Sortable, { type SortableEvent } from 'sortablejs';
import type {
  ArrayPropDef,
  BlockInstance,
  ObjectArrayItemDef,
  SchemaMap,
  SeoData,
} from '../../../types/index.js';
import {
  isPrimitivePropDef,
  validateBlockPropsAgainstSchema,
  type BlockValidationIssue,
} from '../../../utils/block-validation.js';
import {
  authHeaders,
  closeDialog,
  fetchJson,
  fetchOk,
  getActiveContentLocale,
  openDialog,
  showAlert,
  showConfirm,
  showToast,
} from './common.js';
import { ct } from '../i18n/client.js';
import { mountBlockForm, type BlockFormHandle, type ArrayLimitInfo } from './block-form.js';
import { createLivePreview, type LivePreviewHandle } from './live-preview.js';
import { uploadMedia } from './media-fetch.js';
import { escapeAttr, escapeHtml } from '../../../utils/html-escape.js';

const trashIconSvg =
  '<svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h18"/><path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6"/><path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"/><line x1="10" y1="11" x2="10" y2="17"/><line x1="14" y1="11" x2="14" y2="17"/></svg>';
const pencilIconSvg =
  '<svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M17 3a2.85 2.83 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z"/></svg>';
const copyIconSvg =
  '<svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect width="14" height="14" x="8" y="8" rx="2" ry="2"/><path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2"/></svg>';
const chevronDownSvg =
  '<svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m6 9 6 6 6-6"/></svg>';
const chevronUpSvg =
  '<svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m18 15-6-6-6 6"/></svg>';
const dragHandleSvg =
  '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="9" cy="6" r="1"/><circle cx="15" cy="6" r="1"/><circle cx="9" cy="12" r="1"/><circle cx="15" cy="12" r="1"/><circle cx="9" cy="18" r="1"/><circle cx="15" cy="18" r="1"/></svg>';

type CmsPage = {
  id: string;
  locale: string;
  title: string;
  slug: string | string[];
  status: 'published' | 'draft' | 'archived';
  indexable?: boolean;
  seo?: SeoData;
  blocks: BlockInstance[];
  publishedAt?: string | null;
  createdAt?: string;
  updatedAt?: string;
};

interface PagesResponse {
  pages: CmsPage[];
}

function isInputElement(
  element: Element | null,
): element is HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement {
  return Boolean(
    element &&
      (element instanceof HTMLInputElement ||
        element instanceof HTMLTextAreaElement ||
        element instanceof HTMLSelectElement),
  );
}

export function initPageEditor(): void {
  const dialog = document.getElementById('page-detail-modal') as HTMLDialogElement | null;
  const form = document.getElementById('page-detail-form') as HTMLFormElement | null;
  const titleEl = dialog?.querySelector('[data-detail-modal-title]') as HTMLElement | null;
  const idInput = document.getElementById('page-detail-id') as HTMLInputElement | null;
  const submitBtn = document.getElementById('page-detail-submit') as HTMLButtonElement | null;
  const newBtn = document.getElementById('cms-page-new-btn') as HTMLButtonElement | null;
  const statusInput = document.getElementById('page-detail-status') as HTMLInputElement | null;
  const titleInput = document.getElementById('page-detail-title') as HTMLInputElement | null;
  const slugInput = document.getElementById('page-detail-slug') as HTMLInputElement | null;
  const pagesTbody = document.getElementById('cms-pages-tbody') as HTMLTableSectionElement | null;
  const pagesCount = document.getElementById('cms-pages-count');
  const pagesEmpty = document.getElementById('cms-pages-empty');
  const pagesSearch = document.getElementById('cms-pages-search') as HTMLInputElement | null;
  const pagesStatusFilter = document.getElementById(
    'cms-pages-status-filter',
  ) as HTMLSelectElement | null;
  const indexableInput = document.getElementById(
    'page-detail-indexable',
  ) as HTMLInputElement | null;
  const seoTitleInput = document.getElementById('page-detail-seo-title') as HTMLInputElement | null;
  const seoDescriptionInput = document.getElementById(
    'page-detail-seo-description',
  ) as HTMLTextAreaElement | null;
  const seoCanonicalInput = document.getElementById(
    'page-detail-seo-canonical',
  ) as HTMLInputElement | null;
  const seoNofollowInput = document.getElementById(
    'page-detail-seo-nofollow',
  ) as HTMLInputElement | null;
  const seoImageInput = document.getElementById('page-detail-seo-image') as HTMLInputElement | null;
  const imageThumb = document.getElementById(
    'page-detail-seo-image-thumb',
  ) as HTMLImageElement | null;
  const imageEmpty = document.getElementById('page-detail-seo-image-empty') as HTMLElement | null;
  const imageUploadBtn = document.getElementById(
    'page-detail-seo-image-upload',
  ) as HTMLButtonElement | null;
  const imageFileInput = document.getElementById(
    'page-detail-seo-image-file',
  ) as HTMLInputElement | null;
  const imageRemoveBtn = document.getElementById(
    'page-detail-seo-image-remove',
  ) as HTMLButtonElement | null;
  const publishBtn = document.getElementById('page-detail-publish-btn') as HTMLButtonElement | null;
  const unpublishBtn = document.getElementById(
    'page-detail-unpublish-btn',
  ) as HTMLButtonElement | null;
  const seoFields = document.getElementById('page-detail-seo-fields');
  const seoHiddenHint = document.getElementById('page-detail-seo-hidden-hint');
  const tabSeo = document.getElementById('page-detail-tab-seo') as HTMLButtonElement | null;
  const editorTabs = Array.from(
    document.querySelectorAll<HTMLButtonElement>('#page-detail-form [data-page-tab]'),
  );
  const editorTabPanels = Array.from(
    document.querySelectorAll<HTMLElement>('#page-detail-form [data-page-tabpanel]'),
  );
  const previewFrame = document.getElementById(
    'page-detail-preview-frame',
  ) as HTMLIFrameElement | null;
  const previewStage = document.getElementById('page-detail-preview-stage');
  const previewError = document.getElementById('page-detail-preview-error');
  const previewDevices = document.getElementById('page-detail-preview-devices');
  const editToggle = document.getElementById('page-detail-edit-toggle') as HTMLButtonElement | null;
  const detailLayout = form?.querySelector<HTMLElement>('.cms-page-detail-layout') ?? null;
  const blocksListEl = document.getElementById(
    'page-detail-blocks-list',
  ) as HTMLUListElement | null;
  const blocksEmptyEl = document.getElementById('page-detail-blocks-empty');
  const addBlockBtn = document.getElementById('page-detail-blocks-add') as HTMLButtonElement | null;
  const blockSelectModal = document.getElementById(
    'page-detail-block-select-modal',
  ) as HTMLDialogElement | null;
  const blockSelectList = document.getElementById(
    'page-detail-block-select-list',
  ) as HTMLUListElement | null;

  if (!dialog || !form || !blocksListEl) return;
  const blockList = blocksListEl;

  const preview: LivePreviewHandle | null =
    previewFrame && previewStage && previewError
      ? createLivePreview({
          frame: previewFrame,
          stage: previewStage,
          errorBanner: previewError,
          deviceToolbar: previewDevices,
          buildRequest: () => {
            const { locale, title, slug, indexable, blocks, seo } = buildPagePayload();
            return {
              kind: 'page',
              locale: locale || getActiveContentLocale('es'),
              page: { title, slug, indexable, blocks, seo },
            };
          },
        })
      : null;

  function schedulePreview(): void {
    preview?.schedule();
  }

  /**
   * Below 768px the preview fills the editor and the edit column is a panel over it (spec
   * live-preview R10). Above it the class is inert: CSS shows both columns side by side.
   */
  function setEditorPanelOpen(open: boolean): void {
    detailLayout?.classList.toggle('cms-page-detail-layout--editing', open);
    if (!editToggle) return;
    editToggle.setAttribute('aria-expanded', String(open));
    editToggle.textContent = open ? ct('pageEditor.showPreview') : ct('pageEditor.showEditor');
  }

  let schemaMap: SchemaMap | null = null;
  let blocksList: BlockInstance[] = [];
  let sortableBlocks: Sortable | null = null;
  // Per-block form handles (index → handle). Destroyed and recreated on each renderBlocksList().
  const blockFormHandles = new Map<number, BlockFormHandle>();
  // Per-block open-array-item state (key: "blockIndex::propName" → open item index).
  // Persisted across renderBlocksList() calls so the user doesn't lose expanded state.
  const openArrayItemByKey = new Map<string, number | null>();
  let pagesState: CmsPage[] = [];
  let openBlockIndex: number | null = null;
  const inlineErrors = new Map<string, string>();

  function arrayStateKey(blockIndex: number, propName: string): string {
    return `${blockIndex}::${propName}`;
  }

  function errorKey(
    blockIndex: number,
    propName: string,
    itemIndex?: number,
    fieldName?: string,
  ): string {
    const parts = [
      String(blockIndex),
      propName,
      itemIndex === undefined ? '' : String(itemIndex),
      fieldName || '',
    ];
    return parts.join('::');
  }

  function destroyBlockFormHandles(): void {
    blockFormHandles.forEach((handle) => {
      handle.destroy();
    });
    blockFormHandles.clear();
  }

  function withLocaleHint(label: string, localizable = true): string {
    if (!localizable) return escapeHtml(label);
    return `${escapeHtml(label)} <span class="cms-locale-hint">(${escapeHtml(getActiveContentLocale('es'))})</span>`;
  }

  function annotateStaticLocalizedLabels(): void {
    const localizedForIds = [
      'page-detail-title',
      'page-detail-slug',
      'page-detail-indexable',
      'page-detail-seo-title',
      'page-detail-seo-description',
      'page-detail-seo-canonical',
      'page-detail-seo-nofollow',
    ];

    localizedForIds.forEach((forId) => {
      const label = document.querySelector<HTMLLabelElement>(
        `#page-detail-form label[for="${forId}"]`,
      );
      if (!label) return;
      if (!label.dataset.baseLabel) label.dataset.baseLabel = (label.textContent || '').trim();
      label.innerHTML = withLocaleHint(label.dataset.baseLabel || '', true);
    });

    const imageLabel = document.querySelector<HTMLLabelElement>(
      '#page-detail-seo-fields .cms-field label:not([for])',
    );
    if (imageLabel) {
      if (!imageLabel.dataset.baseLabel)
        imageLabel.dataset.baseLabel = (imageLabel.textContent || '').trim();
      imageLabel.innerHTML = withLocaleHint(imageLabel.dataset.baseLabel || '', true);
    }
  }

  function setFormTitle(label: string, submitLabel = ct('common.save')): void {
    if (titleEl) titleEl.textContent = label;
    if (submitBtn) submitBtn.textContent = submitLabel;
  }

  function switchTab(name: string): void {
    for (const tab of editorTabs) {
      const active = tab.dataset.pageTab === name;
      tab.classList.toggle('cms-page-detail-tab--active', active);
      tab.setAttribute('aria-selected', String(active));
    }
    for (const panel of editorTabPanels) {
      panel.classList.toggle(
        'cms-page-detail-tabpanel--active',
        panel.dataset.pageTabpanel === name,
      );
    }
  }

  function toggleSeoVisibility(visible: boolean): void {
    seoFields?.classList.toggle('cms-hidden', !visible);
    seoHiddenHint?.classList.toggle('cms-hidden', visible);
    tabSeo?.classList.toggle('cms-hidden', !visible);
    if (!visible && tabSeo?.classList.contains('cms-page-detail-tab--active')) switchTab('info');
  }

  function updateStatusButtons(): void {
    const isPublished = statusInput?.value === 'published';
    publishBtn?.classList.toggle('cms-hidden', Boolean(isPublished));
    unpublishBtn?.classList.toggle('cms-hidden', !isPublished);
  }

  function updateSeoImagePreview(url = ''): void {
    if (seoImageInput) seoImageInput.value = url;

    const hasImage = Boolean(url.trim());
    imageThumb?.classList.toggle('cms-hidden', !hasImage);
    if (imageThumb && hasImage) {
      imageThumb.src = url;
      imageThumb.alt = ct('pageEditor.seoImageAlt');
    }

    imageEmpty?.classList.toggle('cms-hidden', hasImage);
    imageRemoveBtn?.classList.toggle('cms-hidden', !hasImage);
    if (imageUploadBtn)
      imageUploadBtn.textContent = hasImage
        ? ct('pageEditor.changeImage')
        : ct('pageEditor.uploadImage');
    schedulePreview();
  }

  function summaryValue(value: unknown): string {
    if (typeof value === 'string') return value.trim();
    if (typeof value === 'number' && !Number.isNaN(value)) return String(value);
    if (typeof value === 'boolean') return value ? ct('common.yes') : ct('common.no');
    return '';
  }

  function objectArrayItemSummary(
    def: ObjectArrayItemDef,
    rawItem: unknown,
    itemIndex: number,
  ): string {
    if (!rawItem || typeof rawItem !== 'object' || Array.isArray(rawItem))
      return ct('pageEditor.blockElement', { n: itemIndex + 1 });

    const item = rawItem as Record<string, unknown>;

    if (def.summaryField) {
      const fromSummaryField = summaryValue(item[def.summaryField]);
      if (fromSummaryField) return fromSummaryField;
    }

    for (const fieldName of Object.keys(def.fields || {})) {
      const candidate = summaryValue(item[fieldName]);
      if (candidate) return candidate;
    }

    return ct('pageEditor.blockElement', { n: itemIndex + 1 });
  }

  function arraySummary(def: ArrayPropDef, rawValue: unknown): string {
    if (!Array.isArray(rawValue)) return '';
    const count = rawValue.length;
    if (count === 0) return `${def.label}: ${ct('pageEditor.arrayCount', { count: 0 })}`;

    if (isPrimitivePropDef(def.item)) {
      const first = summaryValue(rawValue[0]);
      return first
        ? `${ct('pageEditor.arrayCount', { count })} · ${first}`
        : ct('pageEditor.arrayCount', { count });
    }

    const firstObjectSummary = objectArrayItemSummary(def.item, rawValue[0], 0);
    return `${ct('pageEditor.arrayCount', { count })} · ${firstObjectSummary}`;
  }

  function blockSummary(block: BlockInstance): string {
    const schema = schemaMap?.[block.type];
    const values: string[] = [];

    for (const [propName, rawValue] of Object.entries(block.props || {})) {
      const def = schema?.items?.[propName];
      const candidate =
        def?.type === 'array' ? arraySummary(def, rawValue) : summaryValue(rawValue);
      if (candidate) values.push(candidate);
      if (values.length >= 2) break;
    }

    return values.length > 0 ? values.join(' · ') : ct('pageEditor.configureBlock');
  }

  function pageSlugToText(page: Pick<CmsPage, 'slug'>): string {
    return page.slug === '/' || (Array.isArray(page.slug) && page.slug.length === 0)
      ? '/'
      : Array.isArray(page.slug)
        ? `/${page.slug.join('/')}`
        : page.slug;
  }

  function filteredPages(): CmsPage[] {
    const query = pagesSearch?.value.trim().toLowerCase() || '';
    const status = pagesStatusFilter?.value || 'all';
    return pagesState.filter((page) => {
      const matchesQuery =
        !query ||
        page.title.toLowerCase().includes(query) ||
        pageSlugToText(page).toLowerCase().includes(query);
      const matchesStatus = status === 'all' || page.status === status;
      return matchesQuery && matchesStatus;
    });
  }

  function localeQuery(): string {
    const locale = getActiveContentLocale('es');
    return locale ? `?locale=${encodeURIComponent(locale)}` : '';
  }

  function bindPageRowEvents(): void {
    pagesTbody?.querySelectorAll<HTMLElement>('.cms-page-edit').forEach((button) => {
      button.addEventListener('click', () => {
        const id = button.getAttribute('data-id');
        if (id) void openEdit(id).catch(reportFailure);
      });
    });
    pagesTbody?.querySelectorAll<HTMLElement>('.cms-page-delete').forEach((button) => {
      button.addEventListener('click', () => {
        const id = button.getAttribute('data-id');
        if (id) void deletePage(id);
      });
    });
  }

  function renderPagesTable(): void {
    if (!pagesTbody) return;
    const list = filteredPages();
    pagesTbody.innerHTML = list
      .map((page) => {
        const isPublished = page.status === 'published';
        const slug = pageSlugToText(page);
        return (
          '<tr>' +
          `<td class="cms-table-actions"><button type="button" class="cms-table-btn-edit cms-page-edit" data-id="${escapeAttr(page.id)}" aria-label="${ct('common.edit')}">${pencilIconSvg}</button></td>` +
          `<td>${escapeHtml(page.title || ct('dashboard.noTitle'))}</td>` +
          `<td class="cms-table-cell-monospace">${escapeHtml(slug)}</td>` +
          `<td><span class="cms-badge ${isPublished ? 'cms-badge-success' : 'cms-badge-neutral'}">${escapeHtml(isPublished ? ct('status.published') : ct('status.draft'))}</span></td>` +
          `<td><span class="cms-indexable-dot cms-indexable-dot--${page.indexable !== false ? 'yes' : 'no'}" role="img" aria-label="${page.indexable !== false ? ct('status.indexable') : ct('status.notIndexable')}"></span></td>` +
          `<td class="cms-table-actions-delete"><button type="button" class="cms-table-btn-delete cms-page-delete" data-id="${escapeAttr(page.id)}" aria-label="${ct('common.delete')}">${trashIconSvg}</button></td>` +
          '</tr>'
        );
      })
      .join('');

    const publishedCount = pagesState.filter((page) => page.status === 'published').length;
    if (pagesCount)
      pagesCount.textContent = ct('pages.count', { count: list.length, published: publishedCount });
    pagesEmpty?.classList.toggle('cms-hidden', list.length > 0);
    bindPageRowEvents();
  }

  async function refreshPages(): Promise<void> {
    const data = await fetchJson<PagesResponse>(`/cms/api/pages${localeQuery()}`, {
      headers: authHeaders(false),
    });
    pagesState = data.pages || [];
    renderPagesTable();
  }

  /**
   * For fire-and-forget calls (`void f()`), whose rejection would otherwise be an unhandled
   * promise rejection — invisible outside devtools.
   *
   * GET /cms/api/pages fails hard when the schema map cannot be resolved (ADR-0025), and
   * `openEdit` refreshes before opening. Dropped, that failure reads as "clicking Edit does
   * nothing" — the worst kind of bug report, because the user has nothing to report.
   */
  function reportFailure(error: unknown): void {
    showToast(
      error instanceof Error && error.message ? error.message : ct('errors.loadPagesFailed'),
      'error',
      ct('nav.pages'),
    );
  }

  function clearInlineError(
    blockIndex: number,
    propName: string,
    itemIndex?: number,
    fieldName?: string,
  ): boolean {
    let changed = false;

    const exact = errorKey(blockIndex, propName, itemIndex, fieldName);
    if (inlineErrors.delete(exact)) changed = true;

    if (fieldName !== undefined) {
      const itemLevel = errorKey(blockIndex, propName, itemIndex);
      if (inlineErrors.delete(itemLevel)) changed = true;
    }

    return changed;
  }

  function remapOpenArrayStateForBlockMove(oldIndex: number, newIndex: number): void {
    if (openArrayItemByKey.size === 0) return;

    const next = new Map<string, number | null>();

    for (const [key, openIndex] of openArrayItemByKey.entries()) {
      const [rawBlockIndex, propName] = key.split('::');
      const parsedIndex = Number.parseInt(rawBlockIndex || '', 10);
      if (Number.isNaN(parsedIndex) || !propName) continue;

      let mappedIndex = parsedIndex;

      if (parsedIndex === oldIndex) {
        mappedIndex = newIndex;
      } else if (oldIndex < newIndex && parsedIndex > oldIndex && parsedIndex <= newIndex) {
        mappedIndex = parsedIndex - 1;
      } else if (oldIndex > newIndex && parsedIndex >= newIndex && parsedIndex < oldIndex) {
        mappedIndex = parsedIndex + 1;
      }

      next.set(arrayStateKey(mappedIndex, propName), openIndex);
    }

    openArrayItemByKey.clear();
    next.forEach((value, key) => {
      openArrayItemByKey.set(key, value);
    });
  }

  function adjustOpenBlockIndexAfterMove(oldIndex: number, newIndex: number): void {
    if (openBlockIndex === null) return;

    if (openBlockIndex === oldIndex) {
      openBlockIndex = newIndex;
      return;
    }

    if (oldIndex < newIndex && openBlockIndex > oldIndex && openBlockIndex <= newIndex) {
      openBlockIndex -= 1;
      return;
    }

    if (oldIndex > newIndex && openBlockIndex >= newIndex && openBlockIndex < oldIndex) {
      openBlockIndex += 1;
    }
  }

  function updateBlockSummary(blockIndex: number): void {
    const summaryEl = blockList.querySelector<HTMLElement>(
      `.cms-block-item[data-index="${blockIndex}"] .cms-block-item-summary`,
    );
    if (!summaryEl || !blocksList[blockIndex]) return;
    summaryEl.textContent = blockSummary(blocksList[blockIndex]);
  }

  function focusIssue(issue: BlockValidationIssue): void {
    if (issue.blockIndex === undefined) return;

    // Block body scoped to the affected block — block-form renders fields inside it
    const blockEl = blockList.querySelector<HTMLElement>(
      `.cms-block-item[data-index="${issue.blockIndex}"]`,
    );
    if (!blockEl) return;

    let target: Element | null = null;

    if (issue.propName) {
      const body = blockEl.querySelector('.cms-block-item-body');
      if (body) {
        if (issue.itemIndex !== undefined) {
          // Array item: find input with data-array-prop + data-array-item (+ optional data-array-field)
          const candidates = Array.from(
            body.querySelectorAll<HTMLElement>('[data-array-prop][data-array-item]'),
          );
          target =
            candidates.find((element) => {
              const parsedItem = Number.parseInt(element.dataset.arrayItem || '', 10);
              if (element.dataset.arrayProp !== issue.propName) return false;
              if (parsedItem !== issue.itemIndex) return false;
              if (issue.fieldName) return element.dataset.arrayField === issue.fieldName;
              return true;
            }) || null;
        } else {
          // Primitive field: block-form uses data-prop (without data-idx)
          const primitiveCandidates = Array.from(body.querySelectorAll<HTMLElement>('[data-prop]'));
          target =
            primitiveCandidates.find((el) => el.dataset.prop === issue.propName) ||
            body.querySelector(`[data-array-field="true"][data-array-prop="${issue.propName}"]`);
        }
      }
    }

    if (!target) target = blockEl;
    if (!target) return;

    target.scrollIntoView({ behavior: 'smooth', block: 'center' });
    if (isInputElement(target)) target.focus();
  }

  function applyValidationIssue(issue: BlockValidationIssue): void {
    inlineErrors.clear();

    if (issue.blockIndex !== undefined && issue.propName) {
      // Use ct() for localized inline error; fall back to .message (English) if no messageKey
      const localizedMsg = issue.messageKey ? ct(issue.messageKey, issue.params) : issue.message;
      inlineErrors.set(
        errorKey(issue.blockIndex, issue.propName, issue.itemIndex, issue.fieldName),
        localizedMsg,
      );
      openBlockIndex = issue.blockIndex;

      if (issue.itemIndex !== undefined) {
        openArrayItemByKey.set(arrayStateKey(issue.blockIndex, issue.propName), issue.itemIndex);
      }
    }

    renderBlocksList();
    // The faulty field lives in the Blocks tab, which on a narrow screen sits in a closed panel.
    switchTab('blocks');
    setEditorPanelOpen(true);
    requestAnimationFrame(() => focusIssue(issue));
  }

  function renderBlocksList(): void {
    // Snapshot open-array-item state from all live handles before destroying them
    blockFormHandles.forEach((handle, index) => {
      handle.getOpenArrayItems().forEach((openRow, propName) => {
        openArrayItemByKey.set(arrayStateKey(index, propName), openRow);
      });
    });
    destroyBlockFormHandles();
    blockList.innerHTML = '';

    if (blocksList.length === 0) {
      blocksEmptyEl?.classList.remove('cms-hidden');
      blockList.classList.add('cms-hidden');
      sortableBlocks?.destroy();
      sortableBlocks = null;
      return;
    }

    blocksEmptyEl?.classList.add('cms-hidden');
    blockList.classList.remove('cms-hidden');

    blocksList.forEach((block, index) => {
      const schema = schemaMap?.[block.type];
      const name = schema?.name || block.type;
      const summary = blockSummary(block);
      const isOpen = openBlockIndex === index;

      const li = document.createElement('li');
      li.className = 'cms-block-item';
      li.dataset.index = String(index);
      li.innerHTML =
        '<div class="cms-block-item-header">' +
        `<span class="cms-drag-handle" aria-label="${ct('common.drag')}">${dragHandleSvg}</span>` +
        '<div class="cms-block-item-meta">' +
        `<span class="cms-block-item-name">${escapeHtml(name)}</span>` +
        `<span class="cms-block-item-summary">${escapeHtml(summary)}</span>` +
        '</div>' +
        `<button type="button" class="cms-block-item-toggle" aria-expanded="${isOpen ? 'true' : 'false'}" aria-label="${isOpen ? ct('common.collapse') : ct('common.expand')}" data-index="${index}">${isOpen ? chevronUpSvg : chevronDownSvg}</button>` +
        `<button type="button" class="cms-block-item-duplicate" aria-label="${ct('common.duplicate')}" data-index="${index}">${copyIconSvg}</button>` +
        `<button type="button" class="cms-table-btn-delete cms-block-item-delete" aria-label="${ct('common.delete')}" data-index="${index}">${trashIconSvg}</button>` +
        '</div>' +
        `<div class="cms-block-item-body${isOpen ? '' : ' cms-hidden'}"></div>`;

      blockList.appendChild(li);

      const body = li.querySelector<HTMLElement>('.cms-block-item-body');
      if (!schema?.items || !body) return;

      // Build a per-block inlineErrors map in block-form key format ("propName::itemIndex::fieldName")
      // translated from the page-editor key format ("blockIndex::propName::itemIndex::fieldName").
      const blockErrors = new Map<string, string>();
      const blockPrefix = `${index}::`;
      for (const [key, msg] of inlineErrors.entries()) {
        if (key.startsWith(blockPrefix)) {
          blockErrors.set(key.slice(blockPrefix.length), msg);
        }
      }

      // Collect the initial open-array-item state for this block from page-editor state
      const initialOpen = new Map<string, number | null>();
      for (const [key, openRow] of openArrayItemByKey.entries()) {
        if (key.startsWith(blockPrefix)) {
          initialOpen.set(key.slice(blockPrefix.length), openRow);
        }
      }

      block.props ||= {};

      const handle = mountBlockForm({
        container: body,
        schemaItems: schema.items,
        values: block.props,
        onChange(_values, change) {
          schedulePreview();
          // block-form has already mutated block.props in place.
          // If an inline error existed for this field, clear it and re-render the full block list.
          if (change?.propName) {
            if (clearInlineError(index, change.propName, change.itemIndex, change.fieldName)) {
              renderBlocksList();
              return;
            }
          }
          updateBlockSummary(index);
        },
        onArrayLimitReached(info: ArrayLimitInfo) {
          const limitLabel =
            info.limit === 'max'
              ? ct('pageEditor.arrayMaxReached', { value: info.value })
              : ct('pageEditor.arrayMinRequired', { value: info.value });
          void showAlert(limitLabel, ct('pageEditor.fieldLimit'));
        },
        inlineErrors: blockErrors,
        fieldPrefix: `page-block-${index}`,
        initialOpenArrayItems: initialOpen,
      });

      blockFormHandles.set(index, handle);
    });

    blockList.querySelectorAll<HTMLButtonElement>('.cms-block-item-toggle').forEach((button) => {
      button.addEventListener('click', () => {
        const index = Number.parseInt(button.dataset.index || '', 10);
        if (Number.isNaN(index)) return;

        openBlockIndex = openBlockIndex === index ? null : index;
        renderBlocksList();
      });
    });

    blockList.querySelectorAll<HTMLButtonElement>('.cms-block-item-duplicate').forEach((button) => {
      button.addEventListener('click', () => {
        const index = Number.parseInt(button.dataset.index || '', 10);
        if (index < 0 || !blocksList[index]) return;

        const copy = JSON.parse(JSON.stringify(blocksList[index])) as BlockInstance;
        blocksList.splice(index + 1, 0, copy);
        openBlockIndex = index + 1;
        inlineErrors.clear();
        renderBlocksList();
        schedulePreview();
        showToast(ct('pageEditor.blockDuplicated'), 'info', 'Editor');
      });
    });

    blockList.querySelectorAll<HTMLButtonElement>('.cms-block-item-delete').forEach((button) => {
      button.addEventListener('click', () => {
        const index = Number.parseInt(button.dataset.index || '', 10);
        if (index < 0 || !blocksList[index]) return;

        blocksList.splice(index, 1);

        const currentOpenIndex = openBlockIndex;
        if (currentOpenIndex !== null) {
          if (currentOpenIndex === index) openBlockIndex = null;
          if (currentOpenIndex > index) openBlockIndex = currentOpenIndex - 1;
        }

        const nextMap = new Map<string, number | null>();
        for (const [key, openRow] of openArrayItemByKey.entries()) {
          const [rawIndex, propName] = key.split('::');
          const parsed = Number.parseInt(rawIndex || '', 10);
          if (Number.isNaN(parsed) || !propName) continue;
          if (parsed === index) continue;
          const nextIndex = parsed > index ? parsed - 1 : parsed;
          nextMap.set(arrayStateKey(nextIndex, propName), openRow);
        }
        openArrayItemByKey.clear();
        nextMap.forEach((value, key) => {
          openArrayItemByKey.set(key, value);
        });

        inlineErrors.clear();
        renderBlocksList();
        schedulePreview();
        showToast(ct('pageEditor.blockDeleted'), 'info', 'Editor');
      });
    });

    sortableBlocks?.destroy();
    sortableBlocks = Sortable.create(blockList, {
      handle: '.cms-drag-handle',
      ghostClass: 'cms-dragging',
      onEnd(event: SortableEvent) {
        if (
          event.oldIndex === undefined ||
          event.newIndex === undefined ||
          event.oldIndex === event.newIndex
        )
          return;

        const block = blocksList[event.oldIndex];
        blocksList.splice(event.oldIndex, 1);
        blocksList.splice(event.newIndex, 0, block);

        adjustOpenBlockIndexAfterMove(event.oldIndex, event.newIndex);
        remapOpenArrayStateForBlockMove(event.oldIndex, event.newIndex);
        inlineErrors.clear();
        renderBlocksList();
        schedulePreview();
      },
    });
  }

  async function loadSchemaMap(): Promise<void> {
    if (schemaMap) return;

    try {
      schemaMap = await fetchJson<SchemaMap>('/cms/api/block-schemas', {
        headers: authHeaders(false),
      });
    } catch (error) {
      // Disabling the button is not an explanation. Since ADR-0025 the server fails loudly
      // here — with a localized message naming the actual fault — and swallowing it left the
      // owner staring at a dead "add block" control with no idea why. Say what happened.
      //
      // `schemaMap = {}` is truthy, so the guard above makes this run once: one toast, not one
      // per interaction.
      if (addBlockBtn) addBlockBtn.disabled = true;
      schemaMap = {};
      showToast(
        error instanceof Error && error.message
          ? error.message
          : ct('errors.loadBlockSchemasFailed'),
        'error',
        ct('nav.pages'),
      );
    }
  }

  function resetFormForNew(): void {
    if (idInput) idInput.value = '';
    if (titleInput) titleInput.value = ct('pageEditor.defaultTitle');
    if (slugInput) slugInput.value = '/';
    if (statusInput) statusInput.value = 'draft';
    if (indexableInput) indexableInput.checked = true;
    if (seoTitleInput) seoTitleInput.value = '';
    if (seoDescriptionInput) seoDescriptionInput.value = '';
    if (seoCanonicalInput) seoCanonicalInput.value = '';
    if (seoNofollowInput) seoNofollowInput.checked = false;
    updateSeoImagePreview('');
    toggleSeoVisibility(true);
    blocksList = [];
    openBlockIndex = null;
    openArrayItemByKey.clear();
    inlineErrors.clear();
  }

  async function openNew(): Promise<void> {
    resetFormForNew();
    annotateStaticLocalizedLabels();
    await loadSchemaMap();
    renderBlocksList();
    setFormTitle(ct('pageEditor.newPage'));
    updateStatusButtons();
    openEditorDialog();
  }

  function openEditorDialog(): void {
    switchTab('blocks');
    setEditorPanelOpen(false);
    preview?.clear();
    openDialog(dialog);
    preview?.refresh();
  }

  async function openEdit(id: string): Promise<void> {
    if (pagesState.length === 0) await refreshPages();
    const page = pagesState.find((entry) => entry.id === id);
    if (!page) return;

    if (idInput) idInput.value = page.id;
    if (titleInput) titleInput.value = page.title || '';
    if (slugInput) {
      slugInput.value =
        page.slug === '/' || (Array.isArray(page.slug) && page.slug.length === 0)
          ? '/'
          : Array.isArray(page.slug)
            ? `/${page.slug.join('/')}`
            : page.slug;
    }
    if (statusInput) statusInput.value = page.status || 'draft';
    if (indexableInput) indexableInput.checked = page.indexable !== false;

    const seo = page.seo || {};
    if (seoTitleInput) seoTitleInput.value = seo.title || '';
    if (seoDescriptionInput) seoDescriptionInput.value = seo.description || '';
    if (seoCanonicalInput) seoCanonicalInput.value = seo.canonical || '';
    if (seoNofollowInput) seoNofollowInput.checked = Boolean(seo.nofollow);
    updateSeoImagePreview(seo.image || '');
    toggleSeoVisibility(page.indexable !== false);

    blocksList = Array.isArray(page.blocks) ? JSON.parse(JSON.stringify(page.blocks)) : [];
    openBlockIndex = null;
    openArrayItemByKey.clear();
    inlineErrors.clear();
    annotateStaticLocalizedLabels();
    await loadSchemaMap();
    renderBlocksList();
    setFormTitle(ct('pageEditor.editPage'));
    updateStatusButtons();
    openEditorDialog();
  }

  async function deletePage(id: string): Promise<void> {
    const ok = await showConfirm(ct('pageEditor.deleteConfirm'), ct('common.delete'));
    if (!ok) return;

    try {
      const response = await fetch(`/cms/api/pages/${id}`, {
        method: 'DELETE',
        headers: authHeaders(false),
      });
      if (response.status !== 204) throw new Error(ct('pageEditor.pageDeleteError'));
      await refreshPages();
      showToast(ct('pageEditor.pageDeleted'), 'success', ct('nav.pages'));
    } catch {
      await showAlert(ct('pageEditor.pageDeleteError'), ct('dialog.defaultErrorTitle'));
    }
  }

  async function uploadSeoImage(file: File): Promise<void> {
    try {
      const response = await uploadMedia(file);
      const data = (await response.json().catch(() => ({}))) as { url?: string; error?: string };
      if (!response.ok) {
        showToast(data.error || ct('media.uploadFailed'), 'error', ct('media.uploadError'));
        return;
      }
      if (data.url) updateSeoImagePreview(data.url);
    } catch {
      showToast(ct('media.uploadFailed'), 'error', ct('media.uploadError'));
    }
  }

  async function removeSeoImage(): Promise<void> {
    const currentUrl = seoImageInput?.value?.trim() || '';
    const isOwnUpload = currentUrl.startsWith('/uploads/');

    const clearImage = (): void => updateSeoImagePreview('');

    if (!isOwnUpload || !currentUrl) {
      clearImage();
      return;
    }

    try {
      const response = await fetch('/cms/api/upload', {
        method: 'DELETE',
        headers: authHeaders(),
        body: JSON.stringify({ url: currentUrl }),
      });

      if (response.status === 204 || response.status === 404) clearImage();
    } catch {
      clearImage();
    }
  }

  function validateCurrentBlocks(): BlockValidationIssue | null {
    if (!schemaMap || blocksList.length === 0) return null;

    for (let index = 0; index < blocksList.length; index += 1) {
      const block = blocksList[index];
      const schema = schemaMap[block.type];

      if (!schema || !schema.items) {
        return {
          messageKey: 'pageEditor.unknownBlock',
          params: { type: block.type },
          message: ct('pageEditor.unknownBlock', { type: block.type }),
          blockIndex: index,
        };
      }

      const props =
        block.props && typeof block.props === 'object' && !Array.isArray(block.props)
          ? (block.props as Record<string, unknown>)
          : {};

      const issue = validateBlockPropsAgainstSchema(
        schema.name || block.type,
        index,
        schema.items,
        props,
      );
      if (issue) return issue;
    }

    return null;
  }

  function buildSeoPayload(): SeoData {
    return {
      title: seoTitleInput?.value || undefined,
      description: seoDescriptionInput?.value || undefined,
      canonical: seoCanonicalInput?.value || undefined,
      image: seoImageInput?.value || undefined,
      nofollow: Boolean(seoNofollowInput?.checked),
    };
  }

  /** The editor's current state, as sent on save and, projected, to the live preview. */
  function buildPagePayload() {
    return {
      locale: getActiveContentLocale('es') || undefined,
      title: titleInput?.value || ct('pageEditor.defaultTitle'),
      slug: slugInput?.value || '/',
      status: statusInput?.value || 'draft',
      indexable: indexableInput?.checked ?? true,
      blocks: blocksList,
      seo: buildSeoPayload(),
    };
  }

  async function submitForm(): Promise<void> {
    const validationIssue = validateCurrentBlocks();
    if (validationIssue) {
      applyValidationIssue(validationIssue);
      // Use ct() for localized alert message; fall back to English .message if no messageKey
      const alertMsg = validationIssue.messageKey
        ? ct(validationIssue.messageKey, validationIssue.params)
        : validationIssue.message;
      await showAlert(alertMsg, ct('pageEditor.cannotSave'));
      return;
    }

    inlineErrors.clear();

    const id = idInput?.value?.trim() || '';
    const payload = buildPagePayload();

    try {
      await fetchOk(id ? `/cms/api/pages/${id}` : '/cms/api/pages', {
        method: id ? 'PUT' : 'POST',
        headers: authHeaders(),
        body: JSON.stringify(payload),
      });

      closeDialog(dialog);
      await refreshPages();
      showToast(
        id ? ct('pageEditor.pageUpdated') : ct('pageEditor.pageCreated'),
        'success',
        ct('nav.pages'),
      );
    } catch {
      await showAlert(ct('pageEditor.saveError'), ct('dialog.defaultErrorTitle'));
    }
  }

  newBtn?.addEventListener('click', () => void openNew());
  document
    .querySelector<HTMLElement>('[data-open-page-new]')
    ?.addEventListener('click', () => void openNew());
  bindPageRowEvents();
  pagesSearch?.addEventListener('input', renderPagesTable);
  pagesStatusFilter?.addEventListener('change', renderPagesTable);

  indexableInput?.addEventListener('change', () => toggleSeoVisibility(indexableInput.checked));
  for (const tab of editorTabs) {
    tab.addEventListener('click', () => switchTab(tab.dataset.pageTab || 'blocks'));
  }
  // Any typed or toggled value of the form (Info, SEO, block fields) refreshes the preview.
  form.addEventListener('input', schedulePreview);
  form.addEventListener('change', schedulePreview);
  dialog.addEventListener('close', () => preview?.clear());
  editToggle?.addEventListener('click', () =>
    setEditorPanelOpen(editToggle.getAttribute('aria-expanded') !== 'true'),
  );

  imageUploadBtn?.addEventListener('click', () => imageFileInput?.click());
  imageFileInput?.addEventListener('change', () => {
    const file = imageFileInput.files?.[0];
    if (!file) return;
    void uploadSeoImage(file);
    imageFileInput.value = '';
  });
  imageRemoveBtn?.addEventListener('click', () => void removeSeoImage());

  publishBtn?.addEventListener('click', () => {
    if (statusInput) {
      statusInput.value = 'published';
      form.requestSubmit();
    }
  });
  unpublishBtn?.addEventListener('click', () => {
    if (statusInput) {
      statusInput.value = 'draft';
      form.requestSubmit();
    }
  });

  addBlockBtn?.addEventListener('click', async () => {
    await loadSchemaMap();
    if (!schemaMap || !blockSelectList) return;

    blockSelectList.innerHTML = '';
    for (const [type, schema] of Object.entries(schemaMap)) {
      const li = document.createElement('li');
      li.className = 'cms-blocks-select-item';
      li.dataset.type = type;
      const fieldsCount = Object.keys(schema.items || {}).length;
      li.innerHTML =
        `<span class="cms-blocks-select-item-title">${escapeHtml(schema.name || type)}</span>` +
        `<p class="cms-blocks-select-item-text">${fieldsCount === 1 ? ct('pageEditor.fieldsConfigurable', { count: fieldsCount }) : ct('pageEditor.fieldsConfigurablePlural', { count: fieldsCount })}</p>`;
      li.addEventListener('click', () => {
        blocksList.push({ type, props: {} });
        openBlockIndex = blocksList.length - 1;
        inlineErrors.clear();
        renderBlocksList();
        schedulePreview();
        closeDialog(blockSelectModal);
        showToast(ct('pageEditor.blockAdded', { name: schema.name || type }), 'success', 'Editor');
      });
      blockSelectList.appendChild(li);
    }

    openDialog(blockSelectModal);
  });

  blockSelectModal?.addEventListener('click', (event) => {
    const target = event.target as HTMLElement;
    if (
      target.getAttribute('data-close-modal') === 'page-detail-block-select-modal' ||
      target === blockSelectModal
    ) {
      closeDialog(blockSelectModal);
    }
  });
  blockSelectModal?.addEventListener('cancel', () => closeDialog(blockSelectModal));

  dialog.addEventListener('click', (event) => {
    const target = event.target as HTMLElement;
    if (target.getAttribute('data-close-modal') === 'page-detail-modal' || target === dialog)
      closeDialog(dialog);
  });
  dialog.addEventListener('cancel', () => closeDialog(dialog));

  annotateStaticLocalizedLabels();
  window.addEventListener('cms:content-locale-change', () => {
    annotateStaticLocalizedLabels();
    renderBlocksList();
    if (dialog.open) schedulePreview();
    void refreshPages().catch(reportFailure);
  });
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    void submitForm();
  });

  // This is the only path that fills the table: pages.astro ships a loading row and no data
  // (ADR-0037). A swallowed failure would leave the page loading forever, so report it here,
  // at the point it happens, rather than three clicks later when Edit does nothing.
  void refreshPages().catch(reportFailure);
}
