import { useEffect, useRef, type ComponentRef, type RefObject } from 'react';
import { Platform, type View } from 'react-native';

type ScrollOffsetTarget = {
  scrollToOffset: (params: { offset: number; animated?: boolean }) => void;
};

/**
 * Web-only smooth vertical card pager gestures:
 * - Keyboard navigation (ArrowDown / ArrowUp / j / k)
 * - Throttled wheel stepping
 * - Mouse drag swipe with velocity threshold & accidental-click suppression
 * - 320ms cubic ease-out requestAnimationFrame scroll animation
 */
export function useWebCardScroll({
  pager,
  pagerBox,
  active,
  count,
  height,
  enabled,
  reduceMotion,
  onJump,
}: {
  pager: RefObject<ScrollOffsetTarget | null>;
  pagerBox: RefObject<ComponentRef<typeof View> | null>;
  active: number;
  count: number;
  height: number;
  enabled: boolean;
  reduceMotion: boolean;
  onJump: (index: number) => void;
}) {
  const scrollY = useRef(0);
  const animFrame = useRef<number | null>(null);
  const animating = useRef(false);
  const snapTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const wheelLock = useRef(0);
  const wheelAccum = useRef(0);
  const onJumpRef = useRef(onJump);
  onJumpRef.current = onJump;
  const mouseDrag = useRef<{
    startX: number;
    startY: number;
    startScroll: number;
    startTime: number;
    active: boolean;
  } | null>(null);

  function stopScrollAnim() {
    if (animFrame.current !== null && typeof cancelAnimationFrame === 'function') {
      cancelAnimationFrame(animFrame.current);
      animFrame.current = null;
    }
    animating.current = false;
  }

  function smoothScrollTo(targetY: number) {
    stopScrollAnim();
    if (Platform.OS !== 'web') {
      scrollY.current = targetY;
      pager.current?.scrollToOffset({ offset: targetY, animated: !reduceMotion });
      return;
    }
    if (reduceMotion) {
      scrollY.current = targetY;
      pager.current?.scrollToOffset({ offset: targetY, animated: false });
      return;
    }
    const startY = scrollY.current;
    const delta = targetY - startY;
    if (Math.abs(delta) < 1) {
      scrollY.current = targetY;
      pager.current?.scrollToOffset({ offset: targetY, animated: false });
      return;
    }
    const duration = 320;
    const startedAt = performance.now();
    animating.current = true;
    const step = (now: number) => {
      const progress = Math.min(1, (now - startedAt) / duration);
      const eased = 1 - Math.pow(1 - progress, 3);
      const nextY = startY + delta * eased;
      scrollY.current = nextY;
      pager.current?.scrollToOffset({ offset: nextY, animated: false });
      if (progress < 1) {
        animFrame.current = requestAnimationFrame(step);
      } else {
        animFrame.current = null;
        animating.current = false;
        scrollY.current = targetY;
        pager.current?.scrollToOffset({ offset: targetY, animated: false });
      }
    };
    animFrame.current = requestAnimationFrame(step);
  }

  function scheduleSnap(nearestIndex: number) {
    if (Platform.OS !== 'web') return;
    if (snapTimer.current) clearTimeout(snapTimer.current);
    snapTimer.current = setTimeout(() => {
      if (!animating.current && Math.abs(scrollY.current - nearestIndex * height) > 2) {
        smoothScrollTo(nearestIndex * height);
      }
    }, 120);
  }

  useEffect(
    () => () => {
      if (animFrame.current !== null && typeof cancelAnimationFrame === 'function') {
        cancelAnimationFrame(animFrame.current);
      }
      if (snapTimer.current) clearTimeout(snapTimer.current);
    },
    [],
  );

  useEffect(() => {
    if (Platform.OS !== 'web' || !enabled || !count || height <= 0) return;

    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      const tag = target?.tagName?.toLowerCase();
      if (tag === 'input' || tag === 'textarea' || target?.isContentEditable) return;
      if (event.key === 'ArrowDown' || event.key === 'j') {
        if (active < count - 1) {
          event.preventDefault();
          onJumpRef.current(active + 1);
        }
      } else if (event.key === 'ArrowUp' || event.key === 'k') {
        if (active > 0) {
          event.preventDefault();
          onJumpRef.current(active - 1);
        }
      }
    };

    const onWheel = (event: WheelEvent) => {
      if (event.ctrlKey || Math.abs(event.deltaX) > Math.abs(event.deltaY)) return;
      const boxNode = pagerBox.current as unknown as HTMLElement | null;
      const targetNode = event.target as Node | null;
      if (boxNode && targetNode && !boxNode.contains(targetNode)) return;
      event.preventDefault();
      const now = Date.now();
      if (now < wheelLock.current) return;
      wheelAccum.current += event.deltaY;
      if (Math.abs(wheelAccum.current) < 16) return;
      const direction = wheelAccum.current > 0 ? 1 : -1;
      wheelAccum.current = 0;
      const next = active + direction;
      if (next >= 0 && next < count) {
        wheelLock.current = now + 360;
        onJumpRef.current(next);
      }
    };

    const onPointerDown = (event: PointerEvent) => {
      if (event.pointerType !== 'mouse' || event.button !== 0) return;
      const boxNode = pagerBox.current as unknown as HTMLElement | null;
      const targetNode = event.target as HTMLElement | null;
      if (!boxNode || !targetNode || !boxNode.contains(targetNode)) return;
      if (targetNode.closest('input, textarea, select, a')) return;
      stopScrollAnim();
      mouseDrag.current = {
        startX: event.clientX,
        startY: event.clientY,
        startScroll: scrollY.current,
        startTime: performance.now(),
        active: false,
      };
    };

    const onPointerMove = (event: PointerEvent) => {
      const drag = mouseDrag.current;
      if (!drag) return;
      const dx = event.clientX - drag.startX;
      const dy = event.clientY - drag.startY;
      if (!drag.active) {
        if (Math.abs(dy) < 10 || Math.abs(dx) > Math.abs(dy)) return;
        drag.active = true;
        animating.current = true;
        document.body.style.userSelect = 'none';
        window.getSelection()?.removeAllRanges();
      }
      event.preventDefault();
      const maxY = Math.max(0, (count - 1) * height);
      const nextY = Math.max(0, Math.min(maxY, drag.startScroll - dy));
      scrollY.current = nextY;
      pager.current?.scrollToOffset({ offset: nextY, animated: false });
    };

    const endDrag = (event: PointerEvent) => {
      const drag = mouseDrag.current;
      if (!drag) return;
      mouseDrag.current = null;
      if (!drag.active) return;
      document.body.style.userSelect = '';
      animating.current = false;
      const dy = event.clientY - drag.startY;
      const dt = Math.max(1, performance.now() - drag.startTime);
      const velocity = Math.abs(dy) / dt;
      const threshold = Math.min(80, height * 0.14);
      let target = active;
      if (Math.abs(dy) > threshold || velocity > 0.35) {
        target = Math.max(0, Math.min(count - 1, active + (dy < 0 ? 1 : -1)));
      }
      const swallowClick = (clickEvent: MouseEvent) => {
        clickEvent.preventDefault();
        clickEvent.stopPropagation();
      };
      window.addEventListener('click', swallowClick, { capture: true, once: true });
      setTimeout(() => window.removeEventListener('click', swallowClick, { capture: true }), 80);
      onJumpRef.current(target);
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('wheel', onWheel, { passive: false });
    window.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('pointermove', onPointerMove, { passive: false });
    window.addEventListener('pointerup', endDrag);
    window.addEventListener('pointercancel', endDrag);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('wheel', onWheel);
      window.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', endDrag);
      window.removeEventListener('pointercancel', endDrag);
      document.body.style.userSelect = '';
    };
  }, [active, count, enabled, height, pager, pagerBox]);

  return { scrollY, animating, stopScrollAnim, smoothScrollTo, scheduleSnap };
}
