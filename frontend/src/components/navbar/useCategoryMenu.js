import { useCallback, useEffect, useRef, useState } from 'react';

const OPEN_DELAY_MS = 130;  // ignore a cursor that is only passing over
const CLOSE_DELAY_MS = 320; // time to travel from a trigger to the panel

/**
 * Open/close behaviour for the category mega menu, shared by both "All"
 * triggers: hover intent (mouse only), click to pin, outside click, Escape,
 * and keyboard focus moving into and out of the panel.
 */
const useCategoryMenu = () => {
  const [isOpen, setIsOpen] = useState(false);
  const [anchorLeft, setAnchorLeft] = useState(0);
  const pinnedRef = useRef(false);
  const focusPanelRef = useRef(false);
  const timerRef = useRef(null);
  const panelRef = useRef(null);
  const activeTriggerRef = useRef(null);

  const clearTimer = useCallback(() => clearTimeout(timerRef.current), []);

  const close = useCallback(({ restoreFocus = false } = {}) => {
    clearTimer();
    pinnedRef.current = false;
    setIsOpen(false);
    if (restoreFocus) activeTriggerRef.current?.focus();
  }, [clearTimer]);

  const open = useCallback(({ trigger, pinned, focusPanel = false }) => {
    clearTimer();
    activeTriggerRef.current = trigger;
    setAnchorLeft(trigger.getBoundingClientRect().left);
    pinnedRef.current = pinned;
    focusPanelRef.current = focusPanel;
    setIsOpen(true);
    // Already open (by hover): the effect below will not run again.
    if (focusPanel) panelRef.current?.querySelector('a, button')?.focus();
  }, [clearTimer]);

  const scheduleClose = (e) => {
    if (e.pointerType !== 'mouse') return;
    clearTimer();
    if (!pinnedRef.current) timerRef.current = setTimeout(() => close(), CLOSE_DELAY_MS);
  };

  const triggerProps = {
    'aria-haspopup': 'true',
    'aria-expanded': isOpen,
    'aria-controls': 'category-mega-menu',
    'data-category-trigger': '',
    onPointerEnter: (e) => {
      if (e.pointerType !== 'mouse') return;
      clearTimer();
      if (isOpen) return;
      const trigger = e.currentTarget;
      timerRef.current = setTimeout(() => open({ trigger, pinned: false }), OPEN_DELAY_MS);
    },
    onPointerLeave: scheduleClose,
    onClick: (e) => {
      // A click on a hover-opened menu keeps it open; the next one closes it.
      const sameTrigger = activeTriggerRef.current === e.currentTarget;
      if (isOpen && pinnedRef.current && sameTrigger) return close();
      open({ trigger: e.currentTarget, pinned: true, focusPanel: e.detail === 0 });
    },
    onKeyDown: (e) => {
      if (e.key !== 'ArrowDown') return;
      e.preventDefault();
      open({ trigger: e.currentTarget, pinned: true, focusPanel: true });
    }
  };

  const panelProps = {
    id: 'category-mega-menu',
    ref: panelRef,
    style: { '--gnav-mega-left': `${anchorLeft}px` },
    onPointerEnter: clearTimer,
    onPointerLeave: scheduleClose,
    onBlur: (e) => {
      const next = e.relatedTarget;
      if (next && !panelRef.current?.contains(next) && !next.closest('[data-category-trigger]')) close();
    }
  };

  // Keyboard-opened: move focus in once the panel has rendered.
  useEffect(() => {
    if (!isOpen || !focusPanelRef.current) return;
    focusPanelRef.current = false;
    panelRef.current?.querySelector('a, button')?.focus();
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const onPointerDown = (e) => {
      if (panelRef.current?.contains(e.target) || e.target.closest('[data-category-trigger]')) return;
      close();
    };
    const onKeyDown = (e) => {
      if (e.key === 'Escape') close({ restoreFocus: panelRef.current?.contains(document.activeElement) });
    };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [isOpen, close]);

  useEffect(() => clearTimer, [clearTimer]);

  return { isOpen, close, triggerProps, panelProps };
};

export default useCategoryMenu;
