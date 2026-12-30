import React, {useEffect, useRef, useState, useSyncExternalStore} from 'react';
import { BEATS_PER_LOOP, TAIL_START, voices } from './model.js';

const gradients = {
  steel:['#50545a','#363a40','#24272b'],
  inset:['#404449','#2a2d31','#212327'],
  rim:['#afb3b8','#63666a','#040507','#050506'],
  socket:['#090a0b','#000','#313338'],
  silver:['#e1e2e4','#c8c9cb','#8b8e93','#484a4d'],
  keyface:['#bbbcc0','#aaabaf','#9d9fa3'],
  black:['#35383b','#1c1e20','#0d0e0f'],
  display:['#030303','#101112','#090a0b'],
  phosphor:['#f4efe5','#bcb7ae','#e4dfd4']
};

function Materials() {
  return <defs>
    {Object.entries(gradients).map(([id,colors]) =>
      <linearGradient id={id} key={id} x2="0%" y2="100%">
        {colors.map((c,i)=><stop key={i} offset={i/(colors.length-1)} stopColor={c}/>)}
      </linearGradient>)}
    <radialGradient id="screw" cx=".35" cy=".25" r=".75">
      <stop stopColor="#e1e4e6"/><stop offset=".44" stopColor="#50545a"/>
      <stop offset=".8" stopColor="#191c20"/><stop offset="1" stopColor="#64696d"/>
    </radialGradient>
    <filter id="grain" x="0" y="0" width="100%" height="100%">
      <feTurbulence baseFrequency=".39" numOctaves="3" seed="23" stitchTiles="stitch"/>
      <feColorMatrix type="saturate" values="0"/>
      <feComponentTransfer><feFuncA type="linear" slope="0" intercept="1"/></feComponentTransfer>
    </filter>
    <pattern id="texture" width="140" height="140" patternUnits="userSpaceOnUse">
      <rect width="140" height="140" filter="url(#grain)"/>
    </pattern>
    <filter id="shadow" x="-60%" y="-60%" width="220%" height="240%">
      <feDropShadow dx="0" dy="10" stdDeviation="9" floodOpacity=".9"/>
    </filter>
    <filter id="light" x="-150%" y="-150%" width="400%" height="400%">
      <feGaussianBlur stdDeviation="10"/>
    </filter>
  </defs>;
}

function Control({label,disabled,onClick,pressed,children,...rest}) {
  return <g {...rest} className="control" tabIndex={disabled ? -1 : 0} role="button"
    aria-label={label} aria-disabled={!!disabled} aria-pressed={pressed}
    onClick={disabled ? undefined : onClick}
    onKeyDown={e=>{
      if (e.key==='Enter'||e.key===' ') {
        e.preventDefault(); e.stopPropagation();
        if (!disabled && !e.repeat) onClick();
      }
    }}>{children}</g>;
}

function Screw({x,y,outer=false,action,label}) {
  const size=outer ? 17 : 13;
  const metal=<g transform={`translate(${x} ${y})`}>
    <circle cy="2" r={size+2} fill="#030405"/>
    <circle r={size} fill="url(#screw)" stroke="url(#silver)" strokeWidth="1.5"/>
    {outer ? <circle r="7" fill="#060708" stroke="url(#rim)" strokeWidth="2"/> :
      <path d="M-8 0H8 M0 -8V8" transform={`rotate(${(x+y)%65+10})`} stroke="#101214" strokeWidth="4"/>}
  </g>;
  return action ? <Control label={label} onClick={action}>{metal}<circle cx={x} cy={y} r="49" fill="transparent"/></Control> : metal;
}

function Plate({x,y,w,h,outer=false,clear}) {
  const r=outer ? 12 : 20;
  return <g transform={`translate(${x} ${y})`}>
    <rect y="4" width={w} height={h} rx={r} fill="#040506" stroke="#08090a" strokeWidth="5"/>
    <rect width={w} height={h} rx={r} fill={outer?'url(#steel)':'url(#inset)'} stroke="url(#rim)" strokeWidth="5"/>
    <rect x="4" y="4" width={w-8} height={h-8} rx={r-3} fill="url(#texture)" opacity=".17" stroke="#111317" strokeWidth="3"/>
    {!outer && [30,h-30].map(top=><React.Fragment key={top}>
      <Screw x={30} y={top}/><Screw x={w-30} y={top} {...(top===30?clear:{})}/>
    </React.Fragment>)}
  </g>;
}

function Lamp({x,y,color,lit,blink}) {
  return <g transform={`translate(${x} ${y})`} className={blink?'blink':''}>
    {lit && <circle r="24" fill={color} opacity=".53" filter="url(#light)"/>}
    <circle r="18" fill="#0b0c0e" stroke="url(#silver)" strokeWidth="1.5"/>
    <circle r="14" fill={color} opacity={lit?1:.76}/>
    <ellipse cx="-3" cy="-6" rx="8" ry="5" fill="#fff" opacity=".23"/>
  </g>;
}

function Key({x,y,size,children,...props}) {
  const a=size/2;
  return <Control {...props} transform={`translate(${x} ${y})`}>
    {size < 120 && <rect x="-58" y="-75" width="116" height="150" fill="transparent"/>}
    <rect x={-a} y={-a} width={size} height={size} rx="13" fill="#030405" stroke="url(#silver)" strokeWidth="1.5"/>
    <g className="cap">
      <rect x={8-a} y={10-a} width={size-16} height={size-17} rx="11" fill="url(#silver)" stroke="#18191a" strokeWidth="3"/>
      <rect x={13-a} y={14-a} width={size-26} height={size-38} rx="9" fill="url(#keyface)" stroke="url(#rim)" strokeWidth="2"/>
      <rect x={13-a} y={14-a} width={size-26} height={size-38} rx="9" fill="url(#texture)" opacity=".09"/>
      <g transform="translate(0 -5)" fill="#161719" stroke="#e5e5e5" strokeWidth="1.8" paintOrder="stroke">{children}</g>
    </g>
  </Control>;
}

const digits=['abcdef','bc','abdeg','abcdg','bcfg','acdfg','acdefg','abc','abcdefg','abcdfg'];
const bars=['M4 3H22','M23 5V23','M23 28V46','M4 48H22','M3 28V46','M3 5V23','M4 25.5H22'];
function Display({bpm}) {
  return <g transform="translate(144 180)" role="img" aria-label={bpm+' BPM'}>
    <rect width="345" height="125" rx="17" stroke="url(#silver)" strokeWidth="4" fill="url(#display)"/>
    <rect x="5" y="5" width="335" height="115" rx="13" fill="none" stroke="#000" strokeWidth="6"/>
    {String(bpm).padStart(3).split('').map((d,i)=>
      <g key={i} transform={`translate(${32+i*34} 37)`}>
        {bars.map((p,j)=><path key={p} d={p} strokeWidth="5.6" stroke={digits[d]?.includes('abcdefg'[j])?'#dcd7cd':'#151617'}/>)}
      </g>)}
    <path d="M205 89V40H225L229 44V60L225 64H205 M225 64L229 68V82L225 86H205 M243 89V40H263L266 44V61L263 64H243 M280 89V40L292 59L304 40V89" fill="none" stroke="url(#phosphor)" strokeWidth="6" strokeLinejoin="bevel"/>
  </g>;
}

function Dial({x,y,voice,level,setLevel}) {
  const drag=useRef(null);
  const change=v=>setLevel(Math.max(0,Math.min(100,Math.round(v))));
  return <g transform={`translate(${x} ${y})`} className="dial" role="slider" tabIndex={0}
    aria-label={'Громкость · '+voice} aria-valuemin={0} aria-valuemax={100} aria-valuenow={level} aria-valuetext={level+'%'}
    onPointerDown={e=>{
      if (drag.current) return;
      e.currentTarget.setPointerCapture(e.pointerId);
      drag.current={y:e.clientY,level};
    }}
    onPointerMove={e=>{
      if (drag.current && e.currentTarget.hasPointerCapture(e.pointerId)) change(drag.current.level+drag.current.y-e.clientY);
    }}
    onLostPointerCapture={()=>{drag.current=null;}}
    onDoubleClick={()=>change(50)}
    onKeyDown={e=>{
      const values={ArrowUp:level+2,ArrowRight:level+2,ArrowDown:level-2,ArrowLeft:level-2,Home:0,End:100};
      if (Object.hasOwn(values,e.key)) {e.preventDefault();change(values[e.key]);}
    }}>
    <circle r="90" fill="transparent"/>
    {Array.from({length:11},(_,i)=><path key={i} transform={`rotate(${(i-5)*27})`} d="M0 -60V-74" stroke="#d0d1d2" strokeWidth="3"/>)}
    <circle cy="5" r="55" filter="url(#shadow)" fill="#050607"/>
    <g transform={`rotate(${(level-50)*2.7})`}>
      <circle r="52" fill="#141517" stroke="#060607" strokeWidth="4"/>
      <circle r="48" stroke="#050506" strokeDasharray="4 5" strokeWidth="9" fill="none"/>
      <circle cy="-3" r="42" stroke="#090a0a" strokeWidth="3" fill="url(#black)"/>
      <circle cy="-3" r="41" fill="url(#texture)" opacity=".08"/>
      <path d="M0 -55V-22" stroke="#f1f1f1" strokeWidth="7"/>
    </g>
  </g>;
}

function Channel({index,state,store,instrument}) {
  const voice=voices[index], y=index?536:214;
  const selected=index===state.selected;
  const muted=state.muted[index];
  const clear=state.clips[index] && !state.recording ? {
    label:'Очистить маршрут · '+voice.title,
    action:()=>store.dispatch({type:'clip.write',voice:index,clip:null})
  } : undefined;
  return <>
    <Plate x={1402} y={index?369:72} w={606} h={index?306:268} clear={clear}/>
    <path d={`M1563 ${index?429:119}H1956 M1597 ${y-56}v116`} stroke="#c7c9cb" strokeWidth="2"/>
    <Control label={voice.title} pressed={selected} disabled={!!state.recording}
      onClick={()=>store.dispatch({type:'voice.select',voice:index})}>
      <rect x="1442" y={y-70} width="145" height="140" fill="transparent"/>
      <Lamp x={1520} y={y} color={voice.color} lit={selected}/>
    </Control>
    <Dial x={1712} y={y} level={state.levels[index]} voice={voice.title} setLevel={v=>instrument.setLevel(index,v)}/>
    <Key x={1896} y={y} size={130} label={'Приглушить · '+voice.title} pressed={muted} onClick={()=>instrument.toggleMute(index)}>
      <path d="M-23 -8H-15L-3 -18V18L-15 8H-23Z M7 -9L24 9M24 -9L7 9" fill="none" stroke={muted?'#94271c':'#111214'} strokeWidth="5"/>
    </Key>
  </>;
}

function Sequence({state,store,instrument}) {
  const [beat,setBeat]=useState(-1);
  useEffect(()=>{
    if (!state.playing) {setBeat(-1);return;}
    let frame;
    function update(){
      setBeat(Math.floor(instrument.ticksNow()/instrument.loopLength()*BEATS_PER_LOOP)%BEATS_PER_LOOP);
      frame=requestAnimationFrame(update);
    }
    update();
    return ()=>cancelAnimationFrame(frame);
  },[state.playing,instrument]);
  return <>
    <Plate x={54} y={410} w={1308} h={282}/>
    <path d="M229 461H1300" stroke="#babec3" strokeWidth="2"/>
    {[126,737].map(x=><rect key={x} x={x} y="508" width="558" height="145" rx="18" fill="url(#socket)" stroke="url(#silver)" strokeWidth="1.5"/>)}
    {Array.from({length:BEATS_PER_LOOP},(_,i)=>{
      const x=200+136*i+(i>=4?68:0),tail=i>=TAIL_START;
      return <React.Fragment key={i}>
        {beat===i && <g><rect x={x-19} y="488" width="38" height="12" filter="url(#light)" fill="white"/>
          <rect x={x-18} y="488" width="36" height="12" fill="#fafafa"/></g>}
        <Key x={x} y={580} size={121} label={(i+1)+(tail?' · Запись последних двух долей':' · Запись всего цикла')}
          disabled={!!state.recording || !state.clips[state.selected]}
          onClick={()=>store.dispatch({type:'punch.set',enabled:tail})}>
          <text textAnchor="middle" y="18" fontFamily="Arial, sans-serif" fontSize="50" fontWeight="bold" transform="scale(.82 1)">{i+1}</text>
        </Key>
      </React.Fragment>;
    })}
    {state.punch && <path d="M1056 495H1027V521 M1268 495H1297V521 M1027 629V655H1056 M1268 655H1297V629"
      stroke="#729fff" strokeWidth="6" fill="none" style={{filter:'drop-shadow(0 0 7px #457aff)'}} pointerEvents="none"/>}
  </>;
}

const compactView = window.matchMedia('(max-width: 700px) and (orientation: portrait)');
function onLayoutChange(callback) {
  compactView.addEventListener('change', callback);
  return () => compactView.removeEventListener('change', callback);
}
const isCompact = () => compactView.matches;

export default function Panel({state,store,instrument,waiting,setTempo,play,record,open,save}) {
  const compact = useSyncExternalStore(onLayoutChange, isCompact, isCompact);
  const height = compact ? 1100 : 763;
  const width = compact ? 1400 : 2061;
  const recording=state.recording;
  const status=recording ? recording.closed?'Вступит на следующем круге':waiting?'Ожидание записи':'Идёт запись':
    state.punch?'Доли 7–8':'Весь цикл';
  return <section className="console" aria-label="Управление инструментом">
    <span className="sr" role="status">{voices[state.selected].title} · {status}</span>
    <svg viewBox={`0 0 ${width} ${height}`} width={width} height={height} role="group" aria-label="Пульт">
      <Materials/>
      <Plate outer x={20} y={22} w={1360} h={375}/>
      <Plate outer x={20} y={406} w={1360} h={333}/>
      {compact ? <Plate outer x={20} y={749} w={1360} h={330}/> : <Plate outer x={1387} y={22} w={655} h={717}/>}
      <Plate x={56} y={69} w={735} h={302}/>
      <Plate x={813} y={69} w={547} h={302}/>
      <path d="M242 129H743" stroke="#c9cccf" strokeWidth="2"/>
      <Display bpm={state.bpm}/>
      <Key x={576} y={241} size={104} label="Уменьшить темп" disabled={state.bpm<=50} onClick={()=>setTempo(state.bpm-2)}>
        <path d="M-15 0H15" stroke="#101114" strokeWidth="7"/>
      </Key>
      <Key x={694} y={241} size={104} label="Увеличить темп" disabled={state.bpm>=160} onClick={()=>setTempo(state.bpm+2)}>
        <path d="M-17 0H17M0 -17V17" stroke="#101114" strokeWidth="7"/>
      </Key>
      <Lamp x={975} y={118} color="#fff" lit={state.playing}/>
      <Lamp x={1190} y={118} color="#568cff" lit={!!recording} blink={waiting||recording?.closed}/>
      <Key x={975} y={245} size={176} label={state.playing?'Стоп':'Пуск'} pressed={state.playing} onClick={play}>
        {state.playing?<rect x="-21" y="-21" width="42" height="42" rx="3"/>:<path d="M-17 -27L26 0L-17 27Z"/>}
      </Key>
      <Key x={1187} y={245} size={176} label={waiting?'Отмена':recording?'Готово':'Запись'} disabled={recording?.closed} pressed={!!recording} onClick={record}>
        <circle r="26"/>
      </Key>
      <Sequence state={state} store={store} instrument={instrument}/>
      {voices.map((voice,index)=>(
        <g key={voice.title} transform={compact ? (index ? 'translate(-666 391)' : 'translate(-1336 710)') : undefined}>
          <Channel index={index} state={state} store={store} instrument={instrument}/>
        </g>
      ))}
      <Screw outer x={50} y={52} action={open} label="Открыть патч"/>
      <Screw outer x={50} y={712} action={save} label="Сохранить патч"/>
      {!compact && <><Screw outer x={2012} y={52}/><Screw outer x={2012} y={712}/></>}
    </svg>
  </section>;
}
