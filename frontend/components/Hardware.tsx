'use client'
import {useEffect,useRef,useState} from 'react'
import {Cpu, CircuitBoard, MemoryStick, Power, PlugZap} from 'lucide-react'
import {PcScene} from './PcScene'
import {Modal,notify} from './Feedback'

type Reading = {
  cpu_name:string;gpu_name:string|null;cpu_pct:number|null;gpu_pct:number|null
  cpu_c:number|null;gpu_c:number|null;ram_used:number;ram_total:number;roblox_ram:number;uptime:number
  power_watts?:number|null;power_estimated?:boolean;power_partial?:boolean;electricity_per_hour?:number|null
}
const gb=(bytes:number)=>(bytes/1024**3).toFixed(1)
const pct=(value?:number|null)=>value==null?'—':Math.round(value)+'%'
const fahrenheit=(value?:number|null)=>value==null?'Temperature unavailable':Math.round(value*1.8+32)+' °F'
function uptime(value:number){
  const minutes=Math.floor(value/60)
  return minutes>=1440?Math.floor(minutes/1440)+'d '+Math.floor(minutes%1440/60)+'h':Math.floor(minutes/60)+'h '+minutes%60+'m'
}
export default function Hardware({active}:{active:number}){
  const [reading,setReading]=useState<Reading|null>(null),[status,setStatus]=useState('Connecting')
  const [updated,setUpdated]=useState<Date|null>(null)
  const [restart,setRestart]=useState<'roblox'|'pc'|null>(null)
  const [pin,setPin]=useState('')
  const [restartError,setRestartError]=useState('')
  const [sending,setSending]=useState(false)
  const submitting=useRef(false)

  function openRestart(target:'roblox'|'pc'){
    setPin('')
    setRestartError('')
    setRestart(target)
  }

  async function confirmRestart(){
    if(!restart || !/^[0-9]{4}$/.test(pin) || submitting.current)return
    submitting.current=true
    setSending(true)
    setRestartError('')
    try{
      const response=await fetch('/api/hardware/restart/'+restart,{
        method:'POST',
        headers:{'Content-Type':'application/json'},
        body:JSON.stringify({pin,confirmed:true}),
      })
      if(!response.ok){
        const data=await response.json().catch(()=>null)
        throw new Error(typeof data?.detail==='string'?data.detail:'The dashboard could not verify the restart request.')
      }
      setRestart(null)
      setPin('')
      notify(restart==='pc'?'PC restart requested.':'Roblox reconnect requested.')
    }catch(error){
      setRestartError(error instanceof Error && error.name!=='TypeError'
        ?error.message:'Connection lost. Check the host before trying again.')
    }finally{
      submitting.current=false
      setSending(false)
    }
  }

  const stage=useRef<HTMLDivElement>(null)
  useEffect(()=>{
    const controller=new AbortController()
    let timer:ReturnType<typeof setTimeout>
    let fetching=false,failed=false
    async function load(){
      clearTimeout(timer)
      if(document.hidden||fetching)return
      fetching=true
      try{
        const response=await fetch('/api/system-health',{cache:'no-store',signal:controller.signal})
        if(!response.ok)throw Error()
        const value=await response.json()
        if(controller.signal.aborted)return
        setReading(value);setStatus('Live');setUpdated(new Date());failed=false
      }catch{
        if(!controller.signal.aborted){setStatus('Offline');if(!failed)notify('Hardware readings unavailable. Retrying…');failed=true}
      }finally{fetching=false;if(!controller.signal.aborted&&!document.hidden)timer=setTimeout(load,10000)}
    }
    load();document.addEventListener('visibilitychange',load)
    return ()=>{controller.abort();clearTimeout(timer);document.removeEventListener('visibilitychange',load)}
  },[])
  const memPct=reading&&reading.ram_total?100*reading.ram_used/reading.ram_total:null
  const blocks=[
    {id:'cpu',title:'Processor',icon:Cpu,name:reading?.cpu_name,metric:pct(reading?.cpu_pct),unit:'load',detail:fahrenheit(reading?.cpu_c),hot:(reading?.cpu_c??0)>80},
    {id:'gpu',title:'Graphics',icon:CircuitBoard,name:reading?.gpu_name,metric:pct(reading?.gpu_pct),unit:'load',detail:fahrenheit(reading?.gpu_c),hot:(reading?.gpu_c??0)>80},
    {id:'ram',title:'Memory',icon:MemoryStick,name:reading?gb(reading.ram_total)+' GB installed':null,metric:reading?gb(reading.ram_used):'—',unit:'GB used',detail:reading?'Roblox · '+gb(reading.roblox_ram)+' GB':'Roblox · —',hot:(memPct??0)>85},
    {id:'psu',title:'Power supply',icon:PlugZap,
      name:reading?.power_watts==null?'Awaiting PSU data':reading.power_partial?'Estimate · GPU excluded':reading.power_estimated?'Estimated wall draw':'Measured AC input',
      metric:reading?.power_watts==null?'—':String(Math.round(reading.power_watts)),unit:'W',
      detail:reading?.electricity_per_hour==null?'':`$${reading.electricity_per_hour.toFixed(3)} / hr`,hot:false},
    {id:'case',title:'System uptime',icon:Power,name:'Corsair 4000D Airflow',metric:reading?uptime(reading.uptime):'—',unit:'',detail:active+' '+(active===1?'account':'accounts')+' active',hot:false},
  ]
  return <section className="hardware-monitor" aria-label="PC hardware telemetry">
    <header className="hardware-header"><h1>PC</h1>
      <span className="hw-status"><i className={'status-dot '+(status==='Live'?'online':'')}/>{status}</span></header>
    <div className="hardware-stage" ref={stage}>
      <PcScene stage={stage}/>
      <svg className="leaders" aria-hidden="true">{blocks.map(b=><g key={b.id} data-leader={b.id} className={b.hot?'hot':''}><polyline/><circle r="2.5"/></g>)}</svg>
      {blocks.map(b=><div key={b.id} data-component={b.id} className={'hw-card '+(b.hot?'hot':'')}>
        <h3><b.icon size={14}/>{b.title}</h3><strong>{b.metric} <em>{b.unit}</em></strong>
        <span>{b.name||'Sensor unavailable'}</span><small>{b.detail}</small>
        {b.id==='case'&&<div className="hw-restart-actions">
          <button type="button" onClick={()=>openRestart('roblox')}>Restart Roblox</button>
          <button type="button" onClick={()=>openRestart('pc')}>Restart PC</button>
        </div>}
      </div>)}
    </div>
    {restart&&<Modal title={restart==='pc'?'Restart PC?':'Restart Roblox?'} close={()=>{if(!sending)setRestart(null)}}>
      <form className="restart-form" onSubmit={event=>{event.preventDefault();void confirmRestart()}}>
        <p>{restart==='pc'
          ? 'This restarts the Windows host and interrupts all sessions. The dashboard will be offline until it starts again.'
          : 'This closes Roblox in the dashboard host’s Windows session. Keep Natro Macro running so it can reconnect.'}</p>
        <label>Restart PIN
          <input autoFocus type="password" inputMode="numeric" autoComplete="off" required
            maxLength={4} pattern="[0-9]{4}" value={pin} disabled={sending}
            onChange={event=>setPin(event.target.value)}/>
        </label>
        {restartError&&<p role="alert">{restartError}</p>}
        <footer>
          <button type="button" disabled={sending} onClick={()=>setRestart(null)}>Cancel</button>
          <button type="submit" className="danger" disabled={sending||!/^[0-9]{4}$/.test(pin)}>Confirm restart</button>
        </footer>
      </form>
    </Modal>}
    <footer className="hardware-footer"><span>{updated?'Last reading '+updated.toLocaleTimeString():'Awaiting reading'}</span></footer>
  </section>
}
