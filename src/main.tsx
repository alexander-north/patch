import {createRoot} from 'react-dom/client'
import {useState} from 'react'
import '@fontsource-variable/inter'
import '@fontsource/ibm-plex-mono/500.css'
function Proof(){
 const [h,move]=useState(720),[length,set]=useState(2500)
 const run=2200+h-720, margin=length-run-150
 return <main style={{maxWidth:720,margin:'6vh auto',fontFamily:'Inter Variable, sans-serif',padding:24,color:'#26312e'}}>
 <b style={{fontSize:26}}>Patch</b>　<small>01　/　CABLE REACH TEST</small>
 <h1>Will it reach at full height?</h1>
 <svg viewBox="0 0 640 300" style={{background:'radial-gradient(#d7d8d0 .8px,transparent 1px) 0 0/14px 14px',width:'100%'}} fill="white" stroke="#283730" strokeWidth="2">
 <path d="M40 276H600"/><rect x="492" y="170" width="85" height="106" rx="4"/>
 <g transform={'translate(0 '+(276-h*.14)+')'}><path d="M100 10v170M408 10v170" strokeWidth="12" strokeDasharray={h*.14-10+' 300'}/>
 <rect x="70" width="380" height="10"/><path d="M255 0v-20"/><rect x="164" y="-100" width="182" height="80" rx="4"/><path stroke="#ca4b27" strokeWidth="4" fill="none" d={'M270 -32V25H470V'+(h*.14-71)+'H492'}/></g></svg>
 <div style={{display:'flex',gap:20,alignItems:'center',flexWrap:'wrap'}}>Desk {h} mm<input style={{flex:1,accentColor:'#c84c23'}} type="range" aria-label="Desk height" min="720" max="1220" step="10" value={h} onChange={e=>move(+e.target.value)}/><select aria-label="Cable length" style={{fontSize:16,padding:8}} value={length} onChange={e=>set(+e.target.value)}><option value="2500">2.50 m cable</option><option value="3000">3.00 m cable</option></select></div>
 <h2 style={{color:margin<0?'#af401b':'#29674b'}}>{length<run?'Short by '+(run-length)+' mm':margin<0?'Reaches without full slack':'Fits'}</h2>
 <p>Route {run} mm　+　150 mm slack　·　{Math.abs(margin)} mm {margin<0?'below target':'to spare'}</p>
 <small>Illustrative calculation from the Patch specification · Drag to raise the desk.</small></main>
}
createRoot(document.getElementById('root')!).render(<Proof/>)
