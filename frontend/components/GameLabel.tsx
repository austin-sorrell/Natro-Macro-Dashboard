import {Fragment} from 'react'
const assets=new Map<string,string>()
for(const name of ['blue flower','bamboo','cactus','clover','coconut','dandelion','mountain top','mushroom','pepper','pine tree','pineapple','pumpkin','rose','spider','strawberry','stump','sunflower','stinger','quest']){
  assets.set(name,'/items/'+name.replaceAll(' ','-')+'.png')
}
for(const name of ['blue clay','red clay','heat treated','hydroponic','tacky','plastic','pesticide','paper','petal','festive','ticket','candy']){
  const src='/effects/'+name.replaceAll(' ','')+'planter.png'
  assets.set(name+' planter',src)
  assets.set(name,src)
}
for(const [label,id] of Object.entries({'planter of plenty':'planterofplenty','balloon blessing':'blessing','wealth clock':'clock','bubble bloat':'bloat','tide blessing':'tideblessing','mondo chick':'mondo','haste':'haste','focus':'focus','baby love':'babylove','honey mark':'honeymark','pollen mark':'pollenmark','pop star':'popstar'}))assets.set(label,'/effects/'+id+'.png')
for(const key of ['vicious bee','stingers'])assets.set(key,'/items/stinger.png')
const pattern=new RegExp('\\b('+[...assets.keys()].sort((a,b)=>b.length-a.length).join('|')+')\\b','ig')
export function GameLabel({text}:{text:string}){
  return <>{text.split(pattern).map((part,i)=><Fragment key={i}>{i%2===1&&<img className="game-label-icon" src={assets.get(part.toLowerCase())} alt=""/>}{part}</Fragment>)}</>
}
