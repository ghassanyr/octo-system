import { useEffect, useRef } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useUndo } from './useUndo';
import { useRedo } from './useRedo';

const CHORD_TIMEOUT = 900;

function isTyping(target: EventTarget | null): boolean {
  return target instanceof HTMLElement && Boolean(target.closest('input, textarea, select, [contenteditable="true"]'));
}

export function useShortcuts() {
  const navigate = useNavigate();
  const location = useLocation();
  const projectId = location.pathname.match(/^\/p\/([^/]+)/)?.[1] ?? null;
  const undo = useUndo(projectId);
  const redo = useRedo(projectId);
  const chordArmed = useRef(false);
  const chordTimer = useRef<number | null>(null);

  useEffect(() => {
    function disarm() {
      chordArmed.current = false;
      if (chordTimer.current !== null) {
        window.clearTimeout(chordTimer.current);
        chordTimer.current = null;
      }
    }

    function arm() {
      chordArmed.current = true;
      if (chordTimer.current !== null) window.clearTimeout(chordTimer.current);
      chordTimer.current = window.setTimeout(disarm, CHORD_TIMEOUT);
    }

    function onKeyDown(event: KeyboardEvent) {
      const typing = isTyping(event.target);

      if (event.key === 'Escape' && chordArmed.current) {
        event.preventDefault();
        disarm();
        return;
      }

      if ((event.ctrlKey || event.metaKey) && !event.shiftKey && event.key.toLowerCase() === 'z') {
        if (typing) return;
        event.preventDefault();
        undo.mutate();
        return;
      }

      if (
        (event.ctrlKey || event.metaKey) &&
        ((event.shiftKey && event.key.toLowerCase() === 'z') ||
          (!event.shiftKey && event.key.toLowerCase() === 'y'))
      ) {
        if (typing) return;
        event.preventDefault();
        redo.mutate();
        return;
      }

      if (typing || event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey) {
        return;
      }

      const key = event.key.toLowerCase();

      if (chordArmed.current) {
        if (key === 'i' || key === 'r') {
          event.preventDefault();
          disarm();
          navigate(key === 'i' ? '/' : '/review');
          return;
        }
        disarm();
      }

      if (key === 'g') {
        event.preventDefault();
        arm();
        return;
      }

      if (event.key === '/') {
        event.preventDefault();
        const input = document.querySelector<HTMLInputElement>('[data-composer-input]');
        input?.focus();
        input?.select();
      }
    }

    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      disarm();
    };
  }, [navigate, undo.mutate, redo.mutate]);
}
