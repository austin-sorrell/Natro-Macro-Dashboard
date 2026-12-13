'use client'
import {useEffect,useRef,useState,type RefObject} from 'react'
import * as THREE from 'three'
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js'
import {OrbitControls} from 'three/addons/controls/OrbitControls.js'

// Positions in the local assembly, in the same frame as the GLB.
const anchors={
  cpu:new THREE.Vector3(-.48,.61,.40),
  gpu:new THREE.Vector3(-.45,.11,.40),
  ram:new THREE.Vector3(.12,.58,-.05),
  psu:new THREE.Vector3(-.95,-1.03,.35),
  case:new THREE.Vector3(1.13,-.77,.06),
}
function disposeScene(root:THREE.Object3D){
  const materials=new Set<THREE.Material>(),geometries=new Set<THREE.BufferGeometry>()
  root.traverse(object=>{
    if(object instanceof THREE.Mesh){
      geometries.add(object.geometry)
      for(const material of [object.material].flat())materials.add(material)
    }
  })
  geometries.forEach(g=>g.dispose())
  const textures=new Set<THREE.Texture>()
  materials.forEach(m=>{
    Object.values(m).forEach(value=>{if(value instanceof THREE.Texture)textures.add(value)})
    m.dispose()
  })
  textures.forEach(texture=>texture.dispose())
}

function terrain(scene:THREE.Scene){
  const geometry=new THREE.PlaneGeometry(30,30,32,32)
  geometry.rotateX(-Math.PI/2)
  const vertices=geometry.getAttribute('position')
  for(let i=0;i<vertices.count;i++){
    const x=vertices.getX(i),z=vertices.getZ(i)
    const distance=Math.min(1,Math.max(0,(Math.hypot(x,z)-3)/7))
    vertices.setY(i,-1.55+distance*(.8*Math.sin(x*.65)+.58*Math.cos(z*.8+x*.42)+.24*Math.sin(i*31)))
  }
  scene.add(new THREE.Mesh(geometry,new THREE.MeshBasicMaterial({color:0x717783,wireframe:true,opacity:.15,transparent:true})))
}

export function PcScene({stage}:{stage:RefObject<HTMLDivElement|null>}){
  const mount=useRef<HTMLDivElement>(null)
  const [unavailable,setUnavailable]=useState(false)
  useEffect(()=>{
    const host=mount.current!,frame=stage.current!
    let renderer:THREE.WebGLRenderer
    try{renderer=new THREE.WebGLRenderer({antialias:true,powerPreference:'low-power'})}
    catch{setUnavailable(true);return}
    renderer.setPixelRatio(Math.min(window.devicePixelRatio,1.5))
    renderer.domElement.setAttribute('aria-label','Rotatable PC model')
    host.appendChild(renderer.domElement)
    const scene=new THREE.Scene()
    scene.background=new THREE.Color(0x000000)
    scene.fog=new THREE.FogExp2(0x000000,.070)
    const camera=new THREE.PerspectiveCamera(34,1,.1,80)
    camera.position.set(3.55,1.85,5.35)
    scene.add(new THREE.HemisphereLight(0xffffff,0x545b66,1.58))
    const key=new THREE.DirectionalLight(0xfff3e2,2.48)
    key.position.set(4,6,3);scene.add(key)
    const rotors:THREE.Object3D[]=[]
    for(const [color,x,y,z] of [[0x8ec8ff,.96,.5,.75],[0xcd9bdb,-.8,.65,.60]]){
      const light=new THREE.PointLight(color,.92,3)
      light.position.set(x,y,z);scene.add(light)
    }
    const controller=new AbortController()
    const loader=new GLTFLoader()
    async function loadModel(){
      try {
        const response=await fetch('/models/pc.glb',{signal:controller.signal})
        if(!response.ok)throw Error()
        const model=await loader.parseAsync(await response.arrayBuffer(),'/models/')
        if(controller.signal.aborted){disposeScene(model.scene);return}
        model.scene.traverse(object=>{
          if(object.name.startsWith('Rotor'))rotors.push(object)
          if(object instanceof THREE.Mesh && object.material.transparent){
            object.material.depthWrite=false
            if(object.material.name==='glass'){
              // A faint studio reflection makes the pane visible at oblique angles.
              object.material.onBeforeCompile=(shader:THREE.WebGLProgramParametersWithUniforms)=>{
                shader.fragmentShader=shader.fragmentShader.replace('#include <opaque_fragment>', `
                  float grazing=pow(1.0-abs(dot(normal,normalize(vViewPosition))),3.0);
                  float streak=smoothstep(.15,.65,reflect(-normalize(vViewPosition),normal).y);
                  outgoingLight+=vec3(.20,.25,.29)*(.32+streak*.7);
                  diffuseColor.a=min(.34,diffuseColor.a+.15*grazing);
                  #include <opaque_fragment>`)
              }
            }
          }
        })
        scene.add(model.scene)
        host.dataset.loaded='true'
      }catch{if(!controller.signal.aborted)setUnavailable(true)}
    }
    loadModel()
    terrain(scene)
    const controls=new OrbitControls(camera,renderer.domElement)
    controls.enablePan=false;controls.enableDamping=true;controls.minDistance=3.8;controls.maxDistance=9
    controls.minPolarAngle=.3;controls.maxPolarAngle=Math.PI*.56;controls.autoRotateSpeed=.28
    const motion=window.matchMedia('(prefers-reduced-motion: reduce)')
    let idleAfter=performance.now()+5000,dragging=false
    controls.addEventListener('start',()=>{dragging=true})
    controls.addEventListener('end',()=>{dragging=false;idleAfter=performance.now()+5000})
    const links=Object.entries(anchors).map(([id,point])=>{
      const node=frame.querySelector<SVGGElement>('[data-leader="'+id+'"]')!
      return {point,label:frame.querySelector<HTMLElement>('[data-component="'+id+'"]')!,line:node.querySelector('polyline')!,dot:node.querySelector('circle')!,left:id==='cpu'||id==='gpu'||id==='psu',x:0,y:0}
    })
    let width=1,height=1
    function resize(){
      width=host.clientWidth;height=host.clientHeight
      if(!width||!height)return
      renderer.setSize(width,height,false);camera.aspect=width/height;camera.updateProjectionMatrix()
      camera.zoom=Math.min(1.0,camera.aspect*1.05)
      camera.updateProjectionMatrix()
      const rect=host.getBoundingClientRect()
      for(const link of links){const box=link.label.getBoundingClientRect();link.x=(link.left?box.right:box.left)-rect.left;link.y=(box.top+box.bottom)/2-rect.top}
    }
    const observer=new ResizeObserver(resize)
    observer.observe(host);links.forEach(link=>observer.observe(link.label));resize()
    const projected=new THREE.Vector3()
    let tick=0,last=0,visible=true
    function draw(now:number){
      tick=0
      if(document.hidden||!visible)return
      tick=requestAnimationFrame(draw)
      if(now-last<1000/30)return
      const delta=Math.min(.1,(now-last)/1000);last=now
      controls.autoRotate=!motion.matches&&!dragging&&now>idleAfter
      if(!motion.matches)for(const rotor of rotors){
        if(rotor.name.startsWith('RotorX'))rotor.rotation.x+=delta*9.4
        else rotor.rotation.y+=delta*10.6
      }
      controls.update(delta)
      renderer.render(scene,camera)
      for(const l of links){
        projected.copy(l.point).project(camera)
        const x=(projected.x+1)*width/2,y=(1-projected.y)*height/2
        const elbow=l.x+(l.left?1:-1)*Math.min(30,width*.03)
        l.line.setAttribute('points',l.x+','+l.y+' '+elbow+','+l.y+' '+x.toFixed(1)+','+y.toFixed(1))
        l.dot.setAttribute('cx',x.toFixed(1));l.dot.setAttribute('cy',y.toFixed(1))
      }
    }
    function schedule(){if(!tick&&!document.hidden&&visible)tick=requestAnimationFrame(draw)}
    const intersection=new IntersectionObserver(([entry])=>{visible=entry.isIntersecting;schedule()})
    intersection.observe(host);document.addEventListener('visibilitychange',schedule);schedule()
    return ()=>{
      cancelAnimationFrame(tick);observer.disconnect();intersection.disconnect();document.removeEventListener('visibilitychange',schedule)
      controls.dispose()
      controller.abort();disposeScene(scene);renderer.dispose();renderer.forceContextLoss();renderer.domElement.remove()
    }
  },[stage])
  return <div className="pc-scene" ref={mount}>{unavailable&&<small>3D view unavailable on this device.</small>}</div>
}
