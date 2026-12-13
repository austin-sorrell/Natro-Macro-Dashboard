'use client'
import {useCallback,useEffect,useRef,useState, type ReactNode} from 'react'
import {createPortal} from 'react-dom'
import {Bell,X} from 'lucide-react'
import {stamp} from './model'

type Notice={id:string;text:string;critical:boolean;ts:number}
export function notify(text:string, critical=false, id=cryptoId()){
  window.dispatchEvent(new CustomEvent('dashboard-notice',{detail:{id,text,critical,ts:Date.now()/1000}}))
}
function cryptoId(){return Date.now()+'-'+Math.random()}
export function useWarning(active:boolean,text:string){
  useEffect(()=>{if(active)notify(text)},[active,text])
}
export function Modal({title,children,close}:{title:string;children:ReactNode;close:()=>void}){
  const ref=useRef<HTMLDialogElement>(null)
  useEffect(()=>{const d=ref.current!;d.showModal();return ()=>d.close()},[])
  return <dialog className="app-modal" ref={ref} aria-label={title} onCancel={e=>{e.preventDefault();close()}}><h2>{title}</h2>{children}</dialog>
}
function Toast({notice,remove}:{notice:Notice;remove:(id:string)=>void}){
  const [closing,setClosing]=useState(false)
  useEffect(()=>{
    const timer=setTimeout(()=>setClosing(true),4780)
    return ()=>clearTimeout(timer)
  },[])
  useEffect(()=>{
    if(!closing)return
    const timer=setTimeout(()=>remove(notice.id),220)
    return ()=>clearTimeout(timer)
  },[closing,notice.id,remove])
  return <article className={notice.critical?'critical':''} data-closing={closing}>
    <span>{notice.text}</span><button data-sensitive aria-label="Dismiss notification" onClick={()=>setClosing(true)}><X size={15}/></button>
  </article>
}
export function Notifications(){
  const [open,setOpen]=useState(false),[history,setHistory]=useState<Notice[]>([]),[toasts,setToasts]=useState<Notice[]>([])
  const [bellPress,setBellPress]=useState(0)
  const remove=useCallback((id:string)=>setToasts(list=>list.filter(n=>n.id!==id)),[])
  const [ready,setReady]=useState(false)
  const box=useRef<HTMLDivElement>(null)
  useEffect(()=>{
    setReady(true)
    let saved:Notice[]=[]
    try{saved=JSON.parse(localStorage.getItem('natro-notices')||'[]')}catch{}
    const seen=new Set(saved.map(n=>n.id))
    setHistory(saved)
    function add(n:Notice,popup:boolean){
      if(seen.has(n.id))return
      seen.add(n.id); saved=[n,...saved].sort((a,b)=>b.ts-a.ts).slice(0,100);setHistory(saved)
      try{localStorage.setItem('natro-notices',JSON.stringify(saved))}catch{}
      if(popup){
        setToasts(v=>[n,...v].slice(0,3))
      }
    }
    const onNotice=(e:Event)=>add((e as CustomEvent<Notice>).detail,true)
    window.addEventListener('dashboard-notice',onNotice)
    const c=new AbortController()
    let firstPoll=true
    async function poll(){
      try{const r=await fetch('/api/notifications',{signal:c.signal,cache:'no-store'});if(!r.ok)return
        const rows=await r.json();if(c.signal.aborted)return
        for(const row of rows.reverse())add({id:row.key,ts:row.ts,text:row.name+' · '+row.summary,critical:row.key.startsWith('macro-')&&(!/^warning:/i.test(row.summary)||/disconnected/i.test(row.summary))},!firstPoll||Date.now()/1000-row.received<30)
        firstPoll=false
      }catch{}
    }
    poll();const interval=setInterval(poll,10000)
    return ()=>{c.abort();clearInterval(interval);window.removeEventListener('dashboard-notice',onNotice)}
  },[])
  useEffect(()=>{
    if(!open)return
    const outside=(e:PointerEvent)=>{if(!box.current?.contains(e.target as Node))setOpen(false)}
    document.addEventListener('pointerdown',outside);return ()=>document.removeEventListener('pointerdown',outside)
  },[open])
  return <div className="notifications" ref={box} onKeyDown={e=>{if(e.key==='Escape')setOpen(false)}}>
    <button className="plain-icon" aria-label="Notifications" aria-expanded={open} onClick={()=>{setOpen(!open);setBellPress(n=>n+1)}}><Bell key={bellPress} className={bellPress?'bell-ring':undefined} size={16}/></button>
    {open&&<section className="notice-history"><h2>Notifications</h2>{!history.length&&<small>No notifications yet.</small>}{history.map(n=><article key={n.id} className={n.critical?'critical':''}>{n.text}<small>{stamp(n.ts)}</small></article>)}</section>}
    {ready&&createPortal(<div className="toast-stack" aria-live="polite">{toasts.map(n=><Toast key={n.id} notice={n} remove={remove}/>)}</div>, document.body)}
  </div>
}
