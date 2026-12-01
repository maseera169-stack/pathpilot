import { useEffect, useRef } from 'react';

// Accessible confirmation modal: focus moves to Cancel, Escape cancels, focus is trapped between the two buttons.
export default function ConfirmDialog({ title, message, confirmLabel = 'Confirm', tone = 'primary', busy = false, onConfirm, onCancel }) {
  const cancelRef = useRef(null);
  const confirmRef = useRef(null);
  useEffect(() => {
    const previous = document.activeElement;
    cancelRef.current?.focus();
    return () => previous?.focus?.();
  }, []);
  const onKeyDown = (e) => {
    if (e.key === 'Escape') onCancel();
    if (e.key === 'Tab') {
      const first = cancelRef.current, last = confirmRef.current;
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    }
  };
  return (
    <div className="modal-scrim" onMouseDown={(e) => e.target === e.currentTarget && onCancel()} onKeyDown={onKeyDown}>
      <div className="modal" role="alertdialog" aria-modal="true" aria-labelledby="dlg-title" aria-describedby="dlg-msg">
        <h2 id="dlg-title">{title}</h2>
        <p id="dlg-msg">{message}</p>
        <div className="actions">
          <button ref={cancelRef} className="btn ghost" onClick={onCancel} disabled={busy}>Cancel</button>
          <button ref={confirmRef} className={`btn ${tone}`} onClick={onConfirm} disabled={busy}>{busy ? 'Working…' : confirmLabel}</button>
        </div>
      </div>
    </div>
  );
}
