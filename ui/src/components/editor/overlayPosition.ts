import {
  useLayoutEffect,
  useRef,
  useState,
  type RefObject,
} from 'react';

export interface OverlayAnchorRect {
  top: number;
  left: number;
  bottom: number;
  right?: number;
}

export interface OverlayBoundaryRect {
  top: number;
  left: number;
  right: number;
  bottom: number;
}

export interface OverlaySize {
  width: number;
  height: number;
}

export interface FloatingOverlayPosition {
  top: number;
  left: number;
  placement: 'bottom' | 'top';
  viewportTop: number;
  viewportLeft: number;
}

type PopoverElement = HTMLElement & {
  showPopover?: () => void;
  hidePopover?: () => void;
};

const CONTAIN_CONTAINING_BLOCK_RE = /\b(paint|layout|strict|content)\b/;
const WILL_CHANGE_CONTAINING_BLOCK_RE = /\b(transform|perspective|filter)\b/;

export function supportsManualPopover(): boolean {
  return (
    typeof HTMLElement !== 'undefined' &&
    typeof HTMLElement.prototype.showPopover === 'function'
  );
}

function isPopoverOpen(element: HTMLElement): boolean {
  try {
    return element.matches(':popover-open');
  } catch {
    return false;
  }
}

export function getFixedContainingBlockOffset(
  element: HTMLElement | null,
): { x: number; y: number } {
  if (!element || typeof window === 'undefined') {
    return { x: 0, y: 0 };
  }

  // Top-layer popovers are positioned relative to the viewport initial containing block.
  if (isPopoverOpen(element)) {
    return { x: 0, y: 0 };
  }

  let cur = element.parentElement;
  while (cur && cur !== document.documentElement) {
    const style = window.getComputedStyle(cur);
    const hasContainingBlock =
      (style.transform && style.transform !== 'none') ||
      (style.perspective && style.perspective !== 'none') ||
      (style.filter && style.filter !== 'none') ||
      (style.backdropFilter && style.backdropFilter !== 'none') ||
      (style.contain && CONTAIN_CONTAINING_BLOCK_RE.test(style.contain)) ||
      (style.willChange && WILL_CHANGE_CONTAINING_BLOCK_RE.test(style.willChange));

    if (hasContainingBlock) {
      const rect = cur.getBoundingClientRect();
      return {
        x: rect.left + cur.clientLeft,
        y: rect.top + cur.clientTop,
      };
    }

    cur = cur.parentElement;
  }

  return { x: 0, y: 0 };
}

export function getOverlayBoundaryRect(
  element: HTMLElement | null,
  viewport: { width: number; height: number },
  padding = 12,
): OverlayBoundaryRect {
  const vp: OverlayBoundaryRect = {
    top: padding,
    left: padding,
    right: Math.max(padding, viewport.width - padding),
    bottom: Math.max(padding, viewport.height - padding),
  };

  const dialog = element?.closest('dialog[open]');
  if (!dialog) {
    return vp;
  }

  const dRect = dialog.getBoundingClientRect();
  if (dRect.width <= 0 || dRect.height <= 0) {
    return vp;
  }

  const top = Math.max(vp.top, dRect.top + padding);
  const bottom = Math.min(vp.bottom, dRect.bottom - padding);
  const left = Math.max(vp.left, dRect.left + padding);
  const right = Math.min(vp.right, dRect.right - padding);

  return {
    top: top < bottom ? top : vp.top,
    bottom: top < bottom ? bottom : vp.bottom,
    left: left < right ? left : vp.left,
    right: left < right ? right : vp.right,
  };
}

export function computeFloatingOverlayPosition(input: {
  anchorRect: OverlayAnchorRect;
  overlaySize: OverlaySize;
  bounds: OverlayBoundaryRect;
  viewport: { width: number; height: number };
  containingBlockOffset?: { x: number; y: number };
  gap?: number;
  padding?: number;
}): FloatingOverlayPosition {
  const {
    anchorRect,
    overlaySize,
    bounds,
    viewport,
    containingBlockOffset = { x: 0, y: 0 },
    gap = 6,
    padding = 12,
  } = input;

  const boundsWidth = bounds.right - bounds.left;
  const minLeft = boundsWidth >= overlaySize.width ? bounds.left : padding;
  const maxLeft =
    boundsWidth >= overlaySize.width
      ? bounds.right - overlaySize.width
      : Math.max(padding, viewport.width - padding - overlaySize.width);
  const viewportLeft = Math.max(minLeft, Math.min(anchorRect.left, maxLeft));

  const belowTop = anchorRect.bottom + gap;
  const spaceBelow = bounds.bottom - belowTop;
  const spaceAbove = anchorRect.top - gap - bounds.top;

  let placement: 'bottom' | 'top';
  let viewportTop: number;

  if (spaceBelow < overlaySize.height && spaceAbove > spaceBelow) {
    placement = 'top';
    viewportTop = Math.max(
      bounds.top,
      anchorRect.top - gap - overlaySize.height,
    );
  } else {
    placement = 'bottom';
    const maxTop = Math.max(bounds.top, bounds.bottom - overlaySize.height);
    viewportTop = Math.max(bounds.top, Math.min(belowTop, maxTop));
  }

  return {
    top: Math.round(viewportTop - containingBlockOffset.y),
    left: Math.round(viewportLeft - containingBlockOffset.x),
    placement,
    viewportTop,
    viewportLeft,
  };
}

function getViewportSize(): { width: number; height: number } {
  if (typeof window === 'undefined') {
    return { width: 1024, height: 768 };
  }
  return {
    width: window.innerWidth || 1024,
    height: window.innerHeight || 768,
  };
}

export function useFloatingOverlayPosition(options: {
  open: boolean;
  elementRef: RefObject<HTMLElement | null>;
  getAnchorRect: () => OverlayAnchorRect | null;
  defaultSize: OverlaySize;
  gap?: number;
  padding?: number;
  deps?: ReadonlyArray<unknown>;
}): {
  top: number;
  left: number;
  placement: 'bottom' | 'top';
  hasPopoverSupport: boolean;
} {
  const {
    open,
    elementRef,
    getAnchorRect,
    defaultSize,
    gap = 6,
    padding = 12,
    deps = [],
  } = options;

  const getAnchorRectRef = useRef(getAnchorRect);
  getAnchorRectRef.current = getAnchorRect;

  const hasPopoverSupport = supportsManualPopover();

  const initialAnchor = open
    ? (getAnchorRect() ?? { top: 120, left: 48, bottom: 120 })
    : { top: 120, left: 48, bottom: 120 };
  const initialViewport = getViewportSize();
  const initialPos = computeFloatingOverlayPosition({
    anchorRect: initialAnchor,
    overlaySize: defaultSize,
    bounds: {
      top: padding,
      left: padding,
      right: Math.max(padding, initialViewport.width - padding),
      bottom: Math.max(padding, initialViewport.height - padding),
    },
    viewport: initialViewport,
    containingBlockOffset: { x: 0, y: 0 },
    gap,
    padding,
  });

  const [pos, setPos] = useState<{
    top: number;
    left: number;
    placement: 'bottom' | 'top';
  }>({
    top: initialPos.top,
    left: initialPos.left,
    placement: initialPos.placement,
  });

  // Layout Effect 1: Promote/demote top-layer popover before measuring layout.
  useLayoutEffect(() => {
    if (!hasPopoverSupport) {
      return;
    }
    const el = elementRef.current as PopoverElement | null;
    if (!el) {
      return;
    }

    if (open) {
      try {
        if (!isPopoverOpen(el)) {
          el.showPopover?.();
        }
      } catch {
        // Ignore environments where popover state cannot transition
      }
      return () => {
        try {
          if (isPopoverOpen(el)) {
            el.hidePopover?.();
          }
        } catch {
          // Ignore cleanup errors
        }
      };
    }

    try {
      if (isPopoverOpen(el)) {
        el.hidePopover?.();
      }
    } catch {
      // Ignore cleanup errors
    }
    return undefined;
  }, [open, hasPopoverSupport, elementRef]);

  // Layout Effect 2: Measure actual overlay dimensions and compute bounded coordinates.
  useLayoutEffect(() => {
    if (!open) {
      return undefined;
    }

    const update = () => {
      const el = elementRef.current;
      const anchor = getAnchorRectRef.current() ?? {
        top: 120,
        left: 48,
        bottom: 120,
      };
      const viewport = getViewportSize();
      const overlaySize: OverlaySize = {
        width: el && el.offsetWidth > 0 ? el.offsetWidth : defaultSize.width,
        height: el && el.offsetHeight > 0 ? el.offsetHeight : defaultSize.height,
      };
      const bounds = getOverlayBoundaryRect(el, viewport, padding);
      const containingBlockOffset = getFixedContainingBlockOffset(el);
      const next = computeFloatingOverlayPosition({
        anchorRect: anchor,
        overlaySize,
        bounds,
        viewport,
        containingBlockOffset,
        gap,
        padding,
      });

      setPos((prev) =>
        prev.top === next.top &&
        prev.left === next.left &&
        prev.placement === next.placement
          ? prev
          : { top: next.top, left: next.left, placement: next.placement },
      );
    };

    update();

    if (typeof window === 'undefined') {
      return undefined;
    }

    window.addEventListener('resize', update);
    window.addEventListener('scroll', update, true);
    return () => {
      window.removeEventListener('resize', update);
      window.removeEventListener('scroll', update, true);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    open,
    elementRef,
    defaultSize.width,
    defaultSize.height,
    gap,
    padding,
    ...deps,
  ]);

  return {
    top: pos.top,
    left: pos.left,
    placement: pos.placement,
    hasPopoverSupport,
  };
}
