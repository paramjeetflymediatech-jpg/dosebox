'use client';

import React, { useLayoutEffect, useRef } from 'react';

const ALLOWED_ELEMENTS = [
  'p',
  'b',
  'i',
  'strong',
  'em',
  'u',
  'br',
  'ul',
  'ol',
  'li',
  'h1',
  'h2',
  'h3',
  'h4',
  'h5',
  'h6',
  'blockquote',
  'span',
  'div',
];

const ALLOWED_SET = new Set(ALLOWED_ELEMENTS);
const DROP_CONTENT_ELEMENTS = new Set([
  'script',
  'style',
  'iframe',
  'object',
  'embed',
  'svg',
  'math',
  'form',
  'input',
  'textarea',
  'select',
  'button',
  'link',
  'meta',
  'base',
]);

/**
 * Decodes common HTML-escaped markup strings (e.g. &lt;p&gt;...&lt;/p&gt;)
 * when content stores escaped tags instead of raw markup.
 */
export function normalizeHtmlInput(raw: string): string {
  const input = String(raw || '').trim();
  if (!input) return '';
  if (!/<[a-z][\s\S]*>/i.test(input) && /&lt;\/?(p|strong|b|em|i|ul|ol|li|br|div|h[1-6])\b/i.test(input)) {
    return input
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&amp;/g, '&')
      .replace(/&quot;/g, '"')
      .replace(/&#39;/g, "'");
  }
  return input;
}

function sanitizeDomTree(sourceNode: Node, targetDoc: Document): Node | null {
  if (sourceNode.nodeType === Node.TEXT_NODE) {
    return targetDoc.createTextNode(sourceNode.textContent || '');
  }

  if (sourceNode.nodeType !== Node.ELEMENT_NODE) {
    return null;
  }

  const el = sourceNode as Element;
  const tag = el.tagName.toLowerCase();

  if (DROP_CONTENT_ELEMENTS.has(tag)) {
    return null;
  }

  if (!ALLOWED_SET.has(tag)) {
    // Preserve safe text/child elements for unrecognized formatting wrappers
    const frag = targetDoc.createDocumentFragment();
    el.childNodes.forEach((child) => {
      const cleanChild = sanitizeDomTree(child, targetDoc);
      if (cleanChild) frag.appendChild(cleanChild);
    });
    return frag;
  }

  const cleanEl = targetDoc.createElement(tag);
  const classAttr = el.getAttribute('class');
  if (classAttr) {
    cleanEl.setAttribute('class', classAttr);
  }

  el.childNodes.forEach((child) => {
    const cleanChild = sanitizeDomTree(child, targetDoc);
    if (cleanChild) cleanEl.appendChild(cleanChild);
  });

  return cleanEl;
}

interface SafeHtmlContentProps {
  html?: string | null;
  fallback?: string;
  className?: string;
}

/**
 * Safely renders rich HTML medicine/clinical text using the native Sanitizer API
 * (`Element.prototype.setHTML`) when available, with a strict allowlist DOMParser
 * fallback for browsers without native Sanitizer support.
 */
export default function SafeHtmlContent({
  html,
  fallback = '',
  className = '',
}: SafeHtmlContentProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const resolved = normalizeHtmlInput(html || '') || fallback;

  useLayoutEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    if (!resolved) {
      container.replaceChildren();
      return;
    }

    const maybeHtml = /<[a-z][\s\S]*>/i.test(resolved) ? resolved : `<p>${resolved.replace(/</g, '&lt;').replace(/>/g, '&gt;')}</p>`;

    if ('setHTML' in Element.prototype && typeof (container as any).setHTML === 'function') {
      (container as any).setHTML(maybeHtml, {
        sanitizer: {
          elements: ALLOWED_ELEMENTS,
          attributes: ['class'],
        },
      });
      return;
    }

    // Strict allowlist fallback using DOMParser + node cloning (no innerHTML write)
    const parsed = new DOMParser().parseFromString(maybeHtml, 'text/html');
    const cleanNodes: Node[] = [];
    parsed.body.childNodes.forEach((node) => {
      const sanitized = sanitizeDomTree(node, document);
      if (sanitized) cleanNodes.push(sanitized);
    });
    container.replaceChildren(...cleanNodes);
  }, [resolved]);

  return (
    <div
      ref={containerRef}
      className={`[&_p]:mb-1.5 [&_p:last-child]:mb-0 [&_strong]:font-bold [&_strong]:text-slate-800 [&_b]:font-bold [&_ul]:list-disc [&_ul]:pl-4 [&_ul]:my-1 [&_ol]:list-decimal [&_ol]:pl-4 [&_ol]:my-1 ${className}`}
    />
  );
}
