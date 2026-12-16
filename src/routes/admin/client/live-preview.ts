/*
Copyright (c) 2026 Nauel Gómez Gamero
Licensed under the Business Source License 1.1
*/

import { withInertNavigation } from '../../../utils/preview-html.js';
import { authHeaders } from './common.js';

/** The devices the preview can emulate (spec live-preview R12). */
export type PreviewDevice = 'desktop' | 'tablet' | 'mobile';

/** Delay between the last edit and the preview request (spec live-preview R11). */
const PREVIEW_DEBOUNCE_MS = 500;

/** Narrowest width the desktop preview renders at; a narrower column scales it down. */
const DESKTOP_MIN_WIDTH = 1280;

const FIXED_DEVICE_WIDTHS: Record<Exclude<PreviewDevice, 'desktop'>, number> = {
  tablet: 768,
  mobile: 375,
};

/**
 * Below this the device selector is not offered: the screen already is the small device, so the
 * preview renders at the width it has (spec live-preview R12). Mirrors the breakpoint in
 * `cms-admin.css`.
 */
const NARROW_SCREEN_QUERY = '(max-width: 768px)';

export interface LivePreviewOptions {
  /** The iframe the preview paints into. Must carry `sandbox="allow-same-origin"`, nothing more. */
  frame: HTMLIFrameElement;
  /** The area the iframe is fitted into; its size drives the scale. */
  stage: HTMLElement;
  /** Shown while the last render failed and the iframe holds an older preview. */
  errorBanner: HTMLElement;
  /** Optional container of `[data-preview-device]` buttons. */
  deviceToolbar?: HTMLElement | null;
  /** Builds the `POST /cms/preview` body from the editor's current, unsaved state. */
  buildRequest: () => unknown;
}

export interface LivePreviewHandle {
  /** Re-renders after the debounce delay; a later call restarts the delay. */
  schedule(): void;
  /** Re-renders now, cancelling any pending or in-flight render. */
  refresh(): void;
  /** Cancels pending work and empties the iframe, e.g. when the editor closes. */
  clear(): void;
  setDevice(device: PreviewDevice): void;
  destroy(): void;
}

/**
 * Tells whether a value names a supported preview device.
 *
 * @param value - A `data-preview-device` attribute value.
 * @returns `true` for `desktop`, `tablet` or `mobile`.
 */
function isPreviewDevice(value: string | undefined): value is PreviewDevice {
  return value === 'desktop' || value === 'tablet' || value === 'mobile';
}

/**
 * Wires a live preview: debounced, abortable renders of the editor's unsaved state through
 * `POST /cms/preview`, painted into a sandboxed iframe that runs no scripts (ADR-0043).
 *
 * @param options - The DOM to drive and the request builder.
 * @returns The handle the editor uses to trigger renders.
 */
export function createLivePreview(options: LivePreviewOptions): LivePreviewHandle {
  const { frame, stage, errorBanner, deviceToolbar, buildRequest } = options;

  let device: PreviewDevice = 'desktop';
  let timer: ReturnType<typeof setTimeout> | null = null;
  let inFlight: AbortController | null = null;
  // Where the reader was, restored on the next `load`. Read only from a document that has loaded:
  // one still loading has not been scrolled back yet and reports 0, which would lose the position
  // when two renders land before the first one finishes loading.
  let pendingScrollY = 0;
  let frameLoaded = false;

  /**
   * Fits the iframe into the stage: it renders at the device width and is scaled down when the
   * stage is narrower, so the visitor's layout (not a squeezed one) is what the editor sees.
   */
  function layout(): void {
    const available = stage.clientWidth;
    const height = stage.clientHeight;
    if (available <= 0 || height <= 0) return;

    const renderWidth = window.matchMedia(NARROW_SCREEN_QUERY).matches
      ? available
      : device === 'desktop'
        ? Math.max(DESKTOP_MIN_WIDTH, available)
        : FIXED_DEVICE_WIDTHS[device];
    const scale = Math.min(1, available / renderWidth);
    const offset = Math.max(0, (available - renderWidth * scale) / 2);

    frame.style.width = `${renderWidth}px`;
    frame.style.height = `${height / scale}px`;
    frame.style.transform = `scale(${scale})`;
    frame.style.left = `${offset}px`;
  }

  /**
   * Makes the preview inert: links and forms of the consumer's site must not navigate or submit
   * (spec live-preview R13). `withInertNavigation` already blocks them while the document loads;
   * this also covers a link that names its own target. The iframe is same-origin, so the panel can
   * reach its document even though the iframe's own scripts never run.
   */
  function onFrameLoad(): void {
    const doc = frame.contentDocument;
    if (!doc) return;
    frameLoaded = true;
    doc.addEventListener(
      'click',
      (event) => {
        const target = event.target as Element | null;
        if (target?.closest?.('a[href]')) event.preventDefault();
      },
      true,
    );
    doc.addEventListener('submit', (event) => event.preventDefault(), true);
    frame.contentWindow?.scrollTo(0, pendingScrollY);
  }

  function setError(visible: boolean): void {
    errorBanner.classList.toggle('cms-hidden', !visible);
  }

  function cancel(): void {
    if (timer !== null) {
      clearTimeout(timer);
      timer = null;
    }
    inFlight?.abort();
    inFlight = null;
  }

  async function render(): Promise<void> {
    cancel();
    const controller = new AbortController();
    inFlight = controller;
    stage.setAttribute('aria-busy', 'true');

    try {
      const response = await fetch('/cms/preview', {
        method: 'POST',
        headers: authHeaders(),
        body: JSON.stringify(buildRequest()),
        signal: controller.signal,
      });
      const html = response.ok ? await response.text() : null;
      if (controller.signal.aborted) return;
      if (html === null) {
        // Keep the last good preview (spec live-preview R14).
        setError(true);
        return;
      }
      if (frameLoaded) pendingScrollY = frame.contentWindow?.scrollY ?? 0;
      frameLoaded = false;
      frame.srcdoc = withInertNavigation(html);
      setError(false);
    } catch (error) {
      if (
        controller.signal.aborted ||
        (error instanceof DOMException && error.name === 'AbortError')
      )
        return;
      setError(true);
    } finally {
      if (inFlight === controller) {
        inFlight = null;
        stage.removeAttribute('aria-busy');
      }
    }
  }

  function setDevice(next: PreviewDevice): void {
    device = next;
    deviceToolbar?.querySelectorAll<HTMLElement>('[data-preview-device]').forEach((button) => {
      button.setAttribute('aria-pressed', String(button.dataset.previewDevice === next));
    });
    stage.dataset.device = next;
    layout();
  }

  function onToolbarClick(event: Event): void {
    const button = (event.target as Element | null)?.closest<HTMLElement>('[data-preview-device]');
    if (isPreviewDevice(button?.dataset.previewDevice)) setDevice(button.dataset.previewDevice);
  }

  const resizeObserver = new ResizeObserver(layout);
  resizeObserver.observe(stage);
  frame.addEventListener('load', onFrameLoad);
  deviceToolbar?.addEventListener('click', onToolbarClick);
  setDevice(device);

  return {
    schedule() {
      if (timer !== null) clearTimeout(timer);
      timer = setTimeout(() => {
        timer = null;
        void render();
      }, PREVIEW_DEBOUNCE_MS);
    },
    refresh() {
      void render();
    },
    clear() {
      cancel();
      stage.removeAttribute('aria-busy');
      pendingScrollY = 0;
      frameLoaded = false;
      frame.srcdoc = '';
      setError(false);
    },
    setDevice,
    destroy() {
      cancel();
      resizeObserver.disconnect();
      frame.removeEventListener('load', onFrameLoad);
      deviceToolbar?.removeEventListener('click', onToolbarClick);
    },
  };
}
