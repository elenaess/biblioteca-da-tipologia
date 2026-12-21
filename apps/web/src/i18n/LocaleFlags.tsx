import { useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Check, ChevronDown, X } from "lucide-react";
import type { WebLocale } from "../../../../packages/domain/src";
import { useLocale } from "./LocaleContext";

type FlagLocale = WebLocale;

function FlagCircle({ locale }: { locale: FlagLocale }) {
  const clip = useId();
  if (locale === "neo") return (
    <svg viewBox="0 0 64 64" aria-hidden="true" focusable="false">
      <defs><clipPath id={clip}><circle cx="32" cy="32" r="32"/></clipPath></defs>
      <g clipPath={`url(#${clip})`}>
        <rect width="64" height="64" fill="#43a9de"/>
        <path d="M7 8L22 5 31 11 28 17 19 19 19 25 26 30 20 36 12 30 4 24ZM25 34L36 36 41 43 34 53 29 61 24 48 20 40ZM41 4L57 10 64 18 56 26 48 24 43 31 37 27 36 19 44 15ZM47 42L55 38 63 45 59 54 49 52Z" fill="#69c970"/>
        <path d="M12 15Q20 7 32 8" stroke="#fff" strokeOpacity=".35" strokeWidth="3" fill="none" strokeLinecap="round"/>
      </g>
    </svg>);
  if (locale === "tok") return (
    <svg viewBox="0 0 64 64" aria-hidden="true" focusable="false">
      <circle cx="32" cy="32" r="32" fill="#ffda59"/>
      <g fill="none" stroke="#25211c" strokeWidth="3.4" strokeLinecap="round" strokeLinejoin="round">
        <circle cx="32" cy="36" r="17"/><path d="M23 37Q32 49 41 37M32 13V7M20 16L16 11M44 16L48 11"/>
      </g>
    </svg>);
  if (locale === "fr" || locale === "ru") return (
    <svg viewBox="0 0 64 64" aria-hidden="true" focusable="false">
      <defs><clipPath id={clip}><circle cx="32" cy="32" r="32"/></clipPath></defs>
      <g clipPath={`url(#${clip})`}>
        <rect width="64" height="64" fill="white"/>
        {locale === "fr" ? <><rect width="21.34" height="64" fill="#23449c"/><rect x="42.66" width="21.34" height="64" fill="#df3b44"/></> : <><rect y="21.33" width="64" height="21.34" fill="#2456ad"/><rect y="42.66" width="64" height="21.34" fill="#df3943"/></>}
      </g>
    </svg>);
  if (locale === "pt") {
    return (
      <svg viewBox="0 0 64 64" aria-hidden="true" focusable="false">
        <defs>
          <clipPath id={clip}><circle cx="32" cy="32" r="32" /></clipPath>
        </defs>
        <g clipPath={`url(#${clip})`}>
          <rect width="64" height="64" fill="#039b3a" />
          <polygon points="32,10 54,32 32,54 10,32" fill="#ffdf00" />
          <circle cx="32" cy="32" r="12" fill="#1f2b88" />
          <path d="M22 29.5c7.5-2.8 14.5-2.8 20 0" fill="none" stroke="#ffffff" strokeWidth="2.4" strokeLinecap="round" />
        </g>
      </svg>
    );
  }
  if (locale === "en") {
    return (
      <svg viewBox="0 0 64 64" aria-hidden="true" focusable="false">
        <defs>
          <clipPath id={clip}><circle cx="32" cy="32" r="32" /></clipPath>
        </defs>
        <g clipPath={`url(#${clip})`}>
          <rect width="64" height="64" fill="#ffffff" />
          {Array.from({ length: 7 }).map((_, i) => (
            <rect key={i} x="0" y={i * 10} width="64" height="5" fill="#c83b32" />
          ))}
          <rect x="0" y="0" width="30" height="28" fill="#22408c" />
          {Array.from({ length: 3 }).flatMap((_, row) =>
            Array.from({ length: 4 }).map((__, col) => (
              <circle key={`${row}-${col}`} cx={5 + col * 6.5 + (row % 2 ? 3 : 0)} cy={6 + row * 7} r="1.2" fill="#ffffff" />
            )),
          )}
        </g>
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 64 64" aria-hidden="true" focusable="false">
      <defs>
        <clipPath id={clip}><circle cx="32" cy="32" r="32" /></clipPath>
      </defs>
      <g clipPath={`url(#${clip})`}>
        <rect x="0" y="0" width="21.34" height="64" fill="#1f8b4c" />
        <rect x="21.33" y="0" width="21.34" height="64" fill="#ffffff" />
        <rect x="42.66" y="0" width="21.34" height="64" fill="#d5423a" />
        <circle cx="32" cy="32" r="4.2" fill="#b7852d" />
        <circle cx="32" cy="32" r="2.1" fill="#8f5b1f" />
      </g>
    </svg>
  );
}

export default function LocaleFlags() {
  const { locale, setLocale, options, t } = useLocale();
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const listId = useId();
  const selected = options.find(option => option.locale === locale);
  useEffect(() => {
    if (!open || !dialog.current) return;
    const element=dialog.current;
    if (typeof element.showModal === "function") element.showModal();
    else element.setAttribute("open", ""); // DOM test fallback
    const current=element.querySelector<HTMLButtonElement>('[aria-pressed="true"]');
    current?.focus({preventScroll:true});
    return () => {
      if (typeof element.close === "function" && element.open) element.close();
    };
  }, [open]);
  function suppressTouchFocus(event: React.PointerEvent<HTMLButtonElement>) {
    // Chrome Android can paint the native press highlight before click, and
    // may start text selection on a long press. Cancel only the touch default;
    // Pointer Events still dispatch click, and keyboard/mouse remain native.
    if(event.pointerType !== "touch")return;
    event.preventDefault();
    const selection=window.getSelection();
    if(selection?.anchorNode && event.currentTarget.contains(selection.anchorNode)){
      selection.removeAllRanges();
    }
  }
  function closeAndFocus() {
    if(dialog.current?.open && typeof dialog.current.close==="function")dialog.current.close();
    setOpen(false);
    trigger.current?.focus({preventScroll:true});
  }
  function navigate(event: React.KeyboardEvent) {
    if(event.key==="Escape"){event.preventDefault();closeAndFocus();return;}
    if(!["ArrowDown","ArrowUp","Home","End"].includes(event.key))return;
    event.preventDefault();
    const list=Array.from(dialog.current?.querySelectorAll<HTMLButtonElement>(".locale-menu-option")??[]);
    if(!list.length)return;
    const current=list.indexOf(document.activeElement as HTMLButtonElement);
    const next=event.key==="Home"?0:event.key==="End"?list.length-1:
      event.key==="ArrowDown"?(current+1)%list.length:current<=0?list.length-1:current-1;
    list[next]?.focus();
  }
  return (
    <section className="locale-picker" aria-label={t("account.language")}>
      <div className="locale-picker-copy">
        <strong>{t("account.language")}</strong>
        <small>{t("account.languageHint")}</small>
        {locale === "neo" && <small>{t("account.neoNotice")}</small>}
      </div>
      <div className="locale-options">
          <button type="button" ref={trigger} className="locale-select"
            aria-label={t("account.language") + ": " + selected?.label} aria-haspopup="dialog" aria-expanded={open}
            aria-controls={open ? listId : undefined} onClick={() => setOpen(true)}
            onPointerDown={suppressTouchFocus} onContextMenu={event=>event.preventDefault()}>
            <span className="locale-flag" aria-hidden="true"><FlagCircle locale={locale}/></span>
            <span className="locale-select-label">{selected?.label}</span>
            <ChevronDown size={17} className="locale-chevron" aria-hidden="true"/>
          </button>
      </div>
      {open && createPortal(
        <dialog id={listId} ref={dialog} className="locale-dialog" aria-label={t("account.language")}
          onCancel={event=>{event.preventDefault();closeAndFocus();}}
          onClick={event=>{if(event.target===event.currentTarget)closeAndFocus();}}
          onKeyDown={navigate} onContextMenu={event=>event.preventDefault()}>
          <div className="locale-menu">
            <header className="locale-menu-header">
              <strong>{t("account.language")}</strong>
              <button type="button" className="locale-menu-close" onPointerDown={suppressTouchFocus} aria-label={t("common.close")} onClick={closeAndFocus}><X size={20}/></button>
            </header>
            <div className="locale-menu-list">
              {options.map(option => <button type="button" key={option.locale} className="locale-menu-option"
                data-locale={option.locale} aria-pressed={option.locale === locale} onPointerDown={suppressTouchFocus}
                onClick={() => { setLocale(option.locale); closeAndFocus(); }}>
                <span className="locale-flag" aria-hidden="true"><FlagCircle locale={option.locale}/></span>
                <span>{option.label}</span>
                {option.locale === locale && <Check size={17} aria-hidden="true" className="locale-check"/>}
              </button>)}
            </div>
          </div>
        </dialog>,document.body)}
    </section>
  );
}
