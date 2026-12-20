import { useEffect, useRef, useState } from "react";
import {
  getDocument,
  GlobalWorkerOptions,
  type PDFDocumentProxy,
  type RenderTask,
} from "pdfjs-dist";
import workerUrl from "pdfjs-dist/build/pdf.worker.min.mjs?url";
import { ExternalLink, Minus, Plus, ChevronLeft, ChevronRight, Maximize, Minimize } from "lucide-react";
import { useLocale } from "../i18n/LocaleContext";
import { repository } from "../context";
import type { Book } from "../../../../packages/domain/src";
GlobalWorkerOptions.workerSrc = workerUrl;

function Viewer({ book }: { book: Book }) {
  const { t } = useLocale();
  const [doc, setDoc] = useState<PDFDocumentProxy | null>(null),
    [page, setPage] = useState(1),
    [zoom, setZoom] = useState(1),
    [error, setError] = useState(""),
    [url, setUrl] = useState("");
  const pane = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const [ratio, setRatio] = useState(1.414);
  const [full, setFull] = useState(false);
  const [draft, setDraft] = useState<string | null>(null);
  const paper = Math.min(900, Math.max(1, width - (width < 600 ? 12 : 44))) * zoom;
  const step = Math.round(paper * ratio) + 12;
  const previous = useRef(step);
  useEffect(() => {
    const el = pane.current!;
    const observer = new ResizeObserver(() => setWidth(el.clientWidth));
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  useEffect(() => {
    if (!full) return;
    const old = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    function key(e: KeyboardEvent) { if (e.key === "Escape") setFull(false); }
    window.addEventListener("keydown", key);
    return () => { document.body.style.overflow = old; window.removeEventListener("keydown", key); };
  }, [full]);
  useEffect(() => {
    const el = pane.current!;
    el.scrollTop = el.scrollTop / previous.current * step;
    el.scrollLeft = (el.scrollWidth - el.clientWidth) / 2;
    previous.current = step;
  }, [step, width, doc]);
  useEffect(() => {
    let alive = true,
      task: ReturnType<typeof getDocument> | undefined;
    void (async () => {
      try {
        if (!repository)
          throw Error(
            "pdf.unavailable",
          );
        const signed = await repository.pdfUrl(book);
        if (!alive) return;
        setUrl(signed);
        task = getDocument({
          url: signed,
          disableRange: false,
          disableStream: true,
          disableAutoFetch: true,
          rangeChunkSize: 262144,
        });
        const document = await task.promise;
        const first = (await document.getPage(1)).getViewport({ scale: 1 });
        if (alive) { setRatio(first.height / first.width); setDoc(document); }
      } catch (e) {
        if (alive)
          setError(
            e instanceof Error && e.message === "pdf.unavailable" ? e.message : "pdf.openFailed",
          );
      }
    })();
    return () => {
      alive = false;
      void task?.destroy();
    };
  }, [book.file_path]);
  async function open() {
    try {
      const fresh = await repository!.pdfUrl(book);
      setUrl(fresh);
      const a = document.createElement("a");
      a.href = fresh;
      a.target = "_blank";
      a.rel = "noopener noreferrer";
      a.click();
    } catch {
      setError("pdf.openFailed");
    }
  }
  const total = doc?.numPages || 1;
  function go(n: number) {
    const target = Math.min(total, Math.max(1, Math.round(n) || page));
    pane.current!.scrollTop = (target - 1) * step;
    setDraft(null);
    setPage(target);
  }
  const start = Math.max(1, page - 2);
  const end = Math.min(total, page + 2 + Math.ceil((pane.current?.clientHeight || 800) / step));
  return <div className={"bdtPdf" + (full ? " expanded" : "")}>
    <style>{`
      .bdtPdf{position:relative;flex:1;min-height:0;isolation:isolate;background:#303134;color:white;border-radius:6px;overflow:hidden}
      .bdtPdf.expanded{position:fixed;inset:0;z-index:10000;border-radius:0}
      .bdtPdf .sheets{position:absolute;inset:0;overflow:auto;overflow-anchor:none;scrollbar-color:#818387 #303134}
      .bdtPdf .sheet{position:absolute;left:0;right:0;margin:auto;display:grid;place-items:center}
      .bdtPdf canvas{display:block;background:white;box-shadow:0 2px 7px #0007;max-width:100%;max-height:100%}
      .bdtPdf .tools{position:absolute;bottom:max(14px,env(safe-area-inset-bottom));left:50%;transform:translateX(-50%);display:flex;align-items:center;justify-content:center;gap:2px;background:#202124f5;border:1px solid #ffffff22;border-radius:24px;padding:3px 6px;box-shadow:0 2px 9px #0005;font:14px system-ui;white-space:nowrap;max-width:98%}
      .bdtPdf button{display:grid;place-items:center;background:none;color:white;border:none;padding:0;width:clamp(24px,8vw,38px);height:38px;border-radius:50%;cursor:pointer}
      .bdtPdf button:hover{background:#ffffff20}
      .bdtPdf button:disabled{opacity:.35;cursor:default}
      .bdtPdf svg{width:18px;height:18px}
      .bdtPdf .tools input{width:42px;height:28px;text-align:center;padding:0;background:#101113;color:white;border:0;border-radius:4px;font:inherit}
      .bdtPdf .tools span{color:#ddd;padding:0 4px}
      .bdtPdf .tools i{height:20px;border-left:1px solid #ffffff40;margin:0 3px}
      @media(max-width:420px){.bdtPdf .tools{gap:0;padding:2px 4px}.bdtPdf .tools i{display:none}.bdtPdf .tools input{width:34px}.bdtPdf .tools span{padding:0 2px;font-size:12px}}
      .bdtPdf .message{position:absolute;top:35%;width:100%;text-align:center;color:white;padding:12px;background:#303134}
    `}</style>
    <div className="sheets" ref={pane} tabIndex={0} aria-label={book.title}
      onScroll={e => {
        const el = e.currentTarget;
        setPage(Math.min(total, 1 + Math.floor((el.scrollTop + Math.min(step * .4, el.clientHeight * .4)) / step)));
      }}>
      {doc && width > 0 && <div style={{position:"relative", width:Math.max(width,paper), height:step * total + Math.max(78, (pane.current?.clientHeight || 0) - step)}}>
        {Array.from({length:end-start+1}, (_,i) => <Sheet key={start+i} doc={doc} n={start+i} step={step} paper={paper}/>)}
      </div>}
    </div>
    {(error || !doc) && <div className="message" role="status">{error ? t(error === "pdf.unavailable" ? "pdf.unavailable" : "pdf.openFailed") : t("pdf.opening")}</div>}
    <div className="tools" role="toolbar" aria-label={t("pdf.viewer")}>
      <button aria-label={t("common.previous")} disabled={page<=1} onClick={()=>go(page-1)}><ChevronLeft/></button>
      <input aria-label={t("pdf.page")} inputMode="numeric" value={draft ?? page} onFocus={e=>e.target.select()}
        onChange={e=>setDraft(e.target.value.replace(/\D/g,""))}
        onBlur={()=>{if(draft!==null) go(Number(draft)||page)}}
        onKeyDown={e=>{if(e.key==="Enter") e.currentTarget.blur()}}/>
      <span>/ {doc?.numPages ?? "…"}</span>
      <button aria-label={t("common.next")} disabled={page>=total} onClick={()=>go(page+1)}><ChevronRight/></button>
      <i/>
      <button aria-label={t("publication.decreaseText")} disabled={zoom<=.75} onClick={()=>setZoom(zoom-.25)}><Minus/></button>
      <button aria-label={t("pdf.fitWidth")} style={{width:44,fontSize:12}} onClick={()=>setZoom(1)}>{zoom*100}%</button>
      <button aria-label={t("publication.increaseText")} disabled={zoom>=3} onClick={()=>setZoom(zoom+.25)}><Plus/></button>
      <button aria-label={t(full?"pdf.exitFullscreen":"pdf.fullscreen")} onClick={()=>setFull(!full)}>{full?<Minimize/>:<Maximize/>}</button>
      {url && <button aria-label={t("pdf.openFile")} onClick={open}><ExternalLink/></button>}
    </div>
  </div>;
}

function Sheet({doc,n,step,paper}:{doc:PDFDocumentProxy;n:number;step:number;paper:number}) {
  const { t } = useLocale();
  const ref = useRef<HTMLCanvasElement>(null);
  const [failed,setFailed] = useState(false);
  useEffect(()=>{
    let active = true;
    let task: RenderTask | undefined;
    const canvas = ref.current!;
    setFailed(false);
    void doc.getPage(n).then(p=>{
      if(!active) return;
      const base = p.getViewport({scale:1});
      const scale = Math.min(paper/base.width,(step-12)/base.height);
      const w = base.width*scale, h = base.height*scale;
      const density = Math.min(window.devicePixelRatio || 1,2,Math.sqrt(3200000/(w*h)),4096/Math.max(w,h));
      const viewport = p.getViewport({scale:scale*density});
      canvas.width = Math.ceil(viewport.width);
      canvas.height = Math.ceil(viewport.height);
      canvas.style.width = w+"px";
      canvas.style.height = h+"px";
      task = p.render({canvas,viewport});
      return task.promise;
    }).catch(()=>{if(active) setFailed(true)});
    return ()=>{active=false;task?.cancel();canvas.width=canvas.height=0};
  },[doc,n,paper,step]);
  return <div className="sheet" style={{top:12+(n-1)*step,width:paper,height:step-12}}>
    <canvas ref={ref} aria-label={t("pdf.page")+" "+n} style={{visibility:failed?"hidden":"visible"}}/>
    {failed && <span style={{position:"absolute"}}>{t("reader.sectionFailed")} ({n})</span>}
  </div>;
}

export default function PdfReader({book}:{book:Book}) {
  return <Viewer key={book.id+":"+book.file_path} book={book}/>;
}
