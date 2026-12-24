import { useEffect, useRef, type ReactNode, type MutableRefObject } from 'react';
import { X } from 'lucide-react';
export function Dialog({ title, children, onClose, className = '' }: { title: string; children: ReactNode; onClose: () => void; className?: string }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => { const el = ref.current; el?.showModal(); return () => el?.close(); }, []);
  return <dialog ref={ref} className={`panel ${className}`} onCancel={onClose} onClick={event => { if (event.target === event.currentTarget) onClose(); }} aria-labelledby="dialog-title">
    <div className="panel-head"><h2 id="dialog-title">{title}</h2><button className="icon-button" onClick={onClose} aria-label="Close"><X size={20} /></button></div>{children}
  </dialog>;
}
export function Joystick({ input }: { input: MutableRefObject<{ x: number; y: number }> }) {
  const stick = useRef<HTMLDivElement>(null);
  const origin = useRef({ x: 0, y: 0 });
  const pointer = useRef<number | null>(null);
  const reset = () => { input.current = { x: 0, y: 0 }; pointer.current = null; if (stick.current) stick.current.style.transform = 'translate(0,0)'; };
  useEffect(() => { window.addEventListener('blur', reset); return () => { window.removeEventListener('blur', reset); reset(); }; }, []);
  return <div className="joystick" aria-label="Drag to walk" role="group" onPointerDown={e => { e.currentTarget.setPointerCapture(e.pointerId); pointer.current = e.pointerId; origin.current = { x: e.clientX, y: e.clientY }; }} onPointerMove={e => {
    if (pointer.current !== e.pointerId) return;
    const dx = e.clientX - origin.current.x, dy = e.clientY - origin.current.y, length = Math.hypot(dx, dy), scale = Math.min(1, 38 / (length || 1));
    input.current = { x: dx * scale / 38, y: dy * scale / 38 };
    if (stick.current) stick.current.style.transform = `translate(${dx * scale}px,${dy * scale}px)`;
  }} onPointerUp={reset} onPointerCancel={reset} onLostPointerCapture={reset}><div ref={stick} className="joystick-knob" /></div>;
}
export function Brand() { return <div className="brand"><span className="monogram">S<span>&</span>S</span><span className="brand-copy">2 YEARS TOGETHER<small>Sanath & Shutrappan</small></span></div>; }
