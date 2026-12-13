'use client'
import { useEffect, useRef, useState } from 'react'
import { Camera } from 'lucide-react'
import { ImageViewer } from './ImageViewer'
import { notify } from './Feedback'
import { Account, stamp } from './model'

type Shot = {id:number; requested:number; state:string; error?:string}
type Gallery = {latest:Shot|null; status:Shot|null; items:Shot[]; more:boolean}

export function Live({account}:{account:Account}) {
  const endpoint = '/api/live/'+account
  const [gallery,setGallery] = useState<Gallery|null>(null)
  const [pages,setPages] = useState([0])
  const [busy,setBusy] = useState(false)
  const [selected,setSelected] = useState<Shot|null>(null)
  const awaiting = useRef<number|null>(null)
  const readFailed = useRef(false)
  const mounted = useRef(true)
  useEffect(()=>{mounted.current=true;return ()=>{mounted.current=false}},[])
  useEffect(()=>{
    const controller = new AbortController()
    let timer:ReturnType<typeof setTimeout>
    async function read(){
      let delay=10000
      try {
        const response=await fetch(endpoint+'?before='+pages.at(-1),{signal:controller.signal,cache:'no-store'})
        if(!response.ok) throw Error()
        const result:Gallery=await response.json()
        if(controller.signal.aborted)return
        setGallery(result)
        readFailed.current=false
        if(result.status && ['pending','working'].includes(result.status.state))delay=1200
        else if(result.status?.id===awaiting.current && result.status?.state==='failed'){
          notify(result.status.error||'Capture failed.',false,'capture-'+account+'-'+result.status.id)
          awaiting.current=null
        }
      } catch {
        if(!controller.signal.aborted && !readFailed.current){notify('Gallery unavailable. Retrying…');readFailed.current=true}
      }
      if(!controller.signal.aborted)timer=setTimeout(read,delay)
    }
    read()
    return ()=>{controller.abort();clearTimeout(timer)}
  },[account,endpoint,pages])
  async function take(){
    setBusy(true)
    try {
      const response=await fetch(endpoint,{method:'POST'})
      const result=await response.json()
      if(!response.ok)throw Error(result.detail||'Capture unavailable.')
      if(!mounted.current)return
      awaiting.current=result.id
      setPages([0])
    } catch(error){notify(error instanceof Error?error.message:'Capture unavailable.')}
    finally{if(mounted.current)setBusy(false)}
  }
  const pending=!!gallery?.status && ['pending','working'].includes(gallery.status.state)
  function picture(shot:Shot){
    return <figure key={shot.id}><button aria-label={'Enlarge screenshot from '+stamp(shot.requested)} onClick={()=>setSelected(shot)}>
      <img src={endpoint+'/'+shot.id} alt={'Roblox screenshot, '+stamp(shot.requested)} loading={shot===gallery?.latest?'eager':'lazy'}/>
    </button><figcaption>{stamp(shot.requested)}</figcaption></figure>
  }
  return <>
    <section className="panel screenshot-panel">
      <div className="panel-head"><h2>Latest screenshot</h2><button className="subtle-btn" disabled={busy||pending} onClick={take}><Camera size={15}/>{busy||pending?'Capturing…':'Take screenshot'}</button></div>
      {gallery?.latest?picture(gallery.latest):<p className="table-empty">{gallery?'No screenshots yet.':'Loading screenshots…'}</p>}
    </section>
    <section className="panel screenshot-panel"><div className="panel-head"><h2>Gallery</h2></div>
      {gallery && !gallery.items.length && <p className="table-empty">Previous screenshots will appear here.</p>}
      <div className="shot-grid">{gallery?.items.map(picture)}</div>
      {(gallery?.more||pages.length>1)&&<footer><button disabled={pages.length===1} onClick={()=>setPages(p=>p.slice(0,-1))}>Newer</button>
        <button disabled={!gallery?.more} onClick={()=>setPages(p=>[...p,gallery!.items.at(-1)!.id])}>Older</button></footer>}
    </section>
    {selected && <ImageViewer close={()=>setSelected(null)} image={{account, ts:selected.requested,
      kind:'Roblox screenshot', url:endpoint+'/'+selected.id, original:'Natro-'+account+'-'+selected.requested+'.jpg'}}/>}
  </>
}
