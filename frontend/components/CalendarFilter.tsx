'use client'
import { useEffect, useRef, useState } from 'react'
import { CalendarDays, ChevronLeft, ChevronRight, X } from 'lucide-react'
const key = (d: Date) => [d.getFullYear(), String(d.getMonth()+1).padStart(2,'0'), String(d.getDate()).padStart(2,'0')].join('-')
export function CalendarFilter({value,change}:{value:string;change:(v:string)=>void}) {
  const [open,setOpen] = useState(false)
  const [month,setMonth] = useState(new Date())
  const box = useRef<HTMLDivElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  const year=month.getFullYear(), m=month.getMonth()
  useEffect(()=>{
    if (!open) return
    const outside=(e:PointerEvent)=>{if(!box.current?.contains(e.target as Node))setOpen(false)}
    document.addEventListener('pointerdown',outside)
    return ()=>document.removeEventListener('pointerdown',outside)
  },[open])
  function close(){setOpen(false);trigger.current?.focus()}
  return <div className="calendar-filter" ref={box} onKeyDown={e=>{if(e.key==='Escape')close()}}>
    <button className="subtle-btn" ref={trigger} aria-expanded={open} onClick={()=>{setMonth(value?new Date(value+'T12:00:00'):new Date());setOpen(!open)}}><CalendarDays size={15}/>{value||'All dates'}</button>
    {value && <button aria-label="Clear date" onClick={()=>change('')}><X size={14}/></button>}
    {open && <div className="calendar-popup" role="dialog" aria-label="Filter report date (EST)">
      <header><button aria-label="Previous month" onClick={()=>setMonth(new Date(year,m-1,1))}><ChevronLeft size={16}/></button>
      <strong>{month.toLocaleDateString('en-US',{month:'long',year:'numeric'})}</strong>
      <button aria-label="Next month" onClick={()=>setMonth(new Date(year,m+1,1))}><ChevronRight size={16}/></button></header>
      <div className="calendar-grid">{['Su','Mo','Tu','We','Th','Fr','Sa'].map(day=><small key={day}>{day}</small>)}
      {Array.from({length:new Date(year,m,1).getDay()},(_,i)=><span key={'blank'+i}/>)}
      {Array.from({length:new Date(year,m+1,0).getDate()},(_,i)=>{const date=key(new Date(year,m,i+1));return <button key={date} aria-label={date} aria-pressed={date===value} onClick={()=>{change(date);close()}}>{i+1}</button>})}</div>
    </div>}
  </div>
}
