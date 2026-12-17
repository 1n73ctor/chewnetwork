'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { sanitizeRichText } from '@/lib/richText';

interface RichTextProps {
  /** Admin-written HTML. Sanitised here; never rendered as given. */
  html?: string | null;
  className?: string;
}

/**
 * Renders an investor update's description.
 *
 * The only place in the portal that sets HTML from stored content, so the
 * sanitising lives behind this one component rather than at each call site -
 * a future screen that shows an update cannot forget to do it.
 */
export default function RichText({ html, className = '' }: RichTextProps) {
  /**
   * Sanitising needs a DOM, so it cannot happen during server rendering.
   * Rendering nothing until mount keeps the server output and the first client
   * render identical - which matters more here than elsewhere, because React
   * treats dangerouslySetInnerHTML as opaque and will NOT patch it up on
   * hydration. Get the first paint wrong and it stays wrong.
   *
   * Nothing flashes in practice: both screens that use this load their content
   * after mount anyway.
   */
  const [mounted, setMounted] = useState(false);
  useEffect(() => { setMounted(true); }, []);

  const safe = useMemo(() => (mounted ? sanitizeRichText(html) : ''), [mounted, html]);

  if (!safe) return null;

  return (
    <div
      className={`rich-text ${className}`}
      // Safe: `safe` is the output of sanitizeRichText, which allowlists tags,
      // attributes and URL schemes and builds its own anchors. See lib/richText.ts.
      dangerouslySetInnerHTML={{ __html: safe }}
    />
  );
}
