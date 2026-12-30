import assert from 'node:assert/strict';
import { encodePatch, decodePatch } from '../src/patch.js';
import { createInstrument } from '../src/audio.js';
import { createStore, nodes, setLayout, originalLayout } from '../src/model.js';
import { mountField } from '../src/canvas.js';

// Run the real scheduler and synthesis graph on a deterministic clock.
// AudioParam spies measure automation, not the sound at the speakers.
let tick = 0, step, pings = 0;
const filters = [], gains = [];
function param() {
  return {
    calls: [],
    setTargetAtTime(v,t) { this.calls.push([v,t]); },
    setValueAtTime() {}, exponentialRampToValueAtTime() {}, cancelScheduledValues() {}
  };
}
function unit() {
  return {
    connect(x) { return x; }, start() {}, stop() {},
    gain:param(), frequency:param(), Q:param(), pan:param(),
    threshold:param(), ratio:param(), delayTime:param()
  };
}
const ctx = {
  sampleRate:48000,
  createGain() { const n=unit(); gains.push(n.gain); return n; },
  createDelay:unit, createStereoPanner:unit, createDynamicsCompressor:unit,
  createBuffer() { return {getChannelData:()=>new Float32Array(1200)}; },
  createBufferSource() { pings++; return unit(); },
  createOscillator:unit,
  createBiquadFilter() { const n=unit(); filters.push(n.frequency); return n; }
};
const transport = {
  PPQ:192, bpm:{getValueAtTime:()=>84}, start() {}, stop() {},
  getTicksAtTime:t=>t*300, scheduleRepeat(fn) { step=fn; }
};
const clock = {
  getTransport:()=>transport, start:async()=>{}, immediate:()=>tick/300,
  getContext:()=>({state:'running',rawContext:ctx}), Frequency:()=>({toFrequency:()=>440})
};
const store = createStore(), i = createInstrument(store,clock);
await i.ready();
const settle = () => new Promise(resolve=>setTimeout(resolve,10));
const select = voice => store.dispatch({type:'voice.select',voice});
const tail = () => store.dispatch({type:'punch.set',enabled:true});
const clips = () => store.getState().clips;

setLayout(originalLayout);
const handlers = {};
globalThis.window = {matchMedia:()=>({matches:false})};
globalThis.ResizeObserver = class {observe() {} disconnect() {}};
globalThis.requestAnimationFrame = globalThis.cancelAnimationFrame = ()=>{};
const bg = new Proxy({createRadialGradient:()=>({addColorStop(){}})}, {get:(t,k)=>t[k]??(()=>{})});
globalThis.document = {createElement:()=>({getContext:()=>bg}),querySelector:()=>({offsetHeight:100})};
const cleanup = mountField({
  getContext:()=>bg, focus(){}, setPointerCapture(){},
  getBoundingClientRect:()=>({width:1000,height:800,left:0,top:0}),
  addEventListener(name,fn){ handlers[name]=fn; }
},store,i);
const pointer = (type,x) => handlers[type]({type,clientX:x,clientY:84+.51*588,pointerId:1,button:0});
pointer('pointerdown',150);
for (const x of [154,175,177,175,150]) pointer('pointermove',x);
assert.equal(pings,1,'no repeat on jitter');
pointer('pointermove',190);
pointer('pointerup',100);
assert.equal(pings,2,'fast return across beacon');
cleanup();
pings=0;
store.dispatch({type:'clip.write',voice:0,clip:i.makeClip([120,240,360].map((tick,node)=>({tick,node})),[])})
store.dispatch({type:'voice.select',voice:1})
i.beginTake()
tick=60;i.addPoint(.1,.5,true);await i.trigger(0)
tick=120;i.addPoint(.3,.1)
tick=240;i.addPoint(.5,.9)
tick=400;i.release('pointer')
i.beginTake()
for(tick=1536;tick<2000;tick+=12) step(tick/300)
await new Promise(r=>setTimeout(r,10))
assert.equal(pings,3)
const clip=store.getState().clips[1]
assert.equal(clip.events.length,1)
assert.equal(clip.points.at(-1).endsStroke,true)
assert.equal(clip.points.at(-1).tick,400)
const cutoff=filters[1].calls.map(c=>c[0])
assert(cutoff.at(-2)>cutoff.at(-1)*5)
assert.equal(gains[4].calls.at(-1)[0],0)
assert.equal(gains[4].calls.filter(c=>c[0]>0).length,1)


const pingClip=clips()[0];
const old=i.makeClip([...clip.events,{node:6,tick:1240}], [...clip.points,{x:.8,y:.7,tick:1240,beginsStroke:true}]);
store.dispatch({type:'clip.write',voice:1,clip:old});
tail();
i.beginTake();
assert.equal(i.take().start,2688);
tick=2650;
i.addPoint(.2,.3,true);
assert.equal(i.take().points.length,0);
tick=2700;
i.addPoint(.1,.8,true);
await i.trigger(4);
tick=2840;
i.addPoint(.2,.1);
i.release('pointer');
i.beginTake();
assert.equal(clips()[1],old);
tick=3072;
step(tick/300);
await settle();
const edited=clips()[1];
assert.deepEqual(edited.events,[...clip.events,{node:4,tick:1164}]);
assert.deepEqual(edited.points.slice(0,clip.points.length),clip.points);
assert.equal(edited.points.at(-1).tick,1304);
assert.equal(clips()[0],pingClip);
tail();
i.beginTake();
for(tick=3084;tick<=4608;tick+=12) {
  if (tick===4356) i.addPoint(.3,.4,true);
  step(tick/300);
}
await settle();
assert.equal(clips()[1],edited,'empty take preserves original');
assert.equal(pings,6,'other voice keeps playing');
select(0);
tail();
i.beginTake();
tick=5800;
await i.trigger(3,{viaKeyboard:true});
i.stop();
assert.equal(clips()[0],pingClip,'stop cancels unfinished edit');
assert.equal(clips()[1],edited);
console.log('Pointer, loop, automation, tail edit, empty take and stop OK');

// Reverse roles. A late event after the scheduler has prepared the loop
// must still land in the new tail; the first six beats stay untouched.
tick=0;
tail();
i.beginTake();
tick=1510;
step(1536/300);
assert.equal(clips()[0],pingClip);
tick=1520;
await i.trigger(5,{viaKeyboard:true});
assert.equal(clips()[0],pingClip);
tick=1536;
await new Promise(resolve=>setTimeout(resolve,110));
assert.deepEqual(clips()[0].events,[...pingClip.events,{node:5,tick:1520}]);
assert.equal(clips()[1],edited);
const roundTrip=JSON.parse(JSON.stringify(edited));
const restored=i.makeClip(roundTrip.events,roundTrip.points);
assert.deepEqual(restored.byStep,edited.byStep);
console.log('Late hit, reverse edit and patch automation OK');
i.setLevel(0,35);
i.toggleMute(0);
assert.equal(gains[0].calls.at(-1)[0],0);
i.toggleMute(0);
assert.equal(gains[0].calls.at(-1)[0],.7);
assert.deepEqual(store.getState().levels,[35,50]);
console.log('Independent level and mute restore OK');

// Exercise touch capture and cancellation at phone viewport sizes.
for (const [width, height, panel, inset] of [
  [320,568,251,0], [390,844,306,34], [430,932,338,34],
  [667,375,162,0], [844,390,169,21]
]) {
  const events = {};
  const played = [];
  let releases = 0;
  let unlocked = 0;
  window.getComputedStyle = () => ({bottom: inset+'px'});
  document.querySelector = () => ({offsetHeight:panel});
  const detach = mountField({
    getContext:()=>bg, focus(){}, setPointerCapture(){},
    getBoundingClientRect:()=>({width,height,left:0,top:0}),
    addEventListener(name,fn){events[name]=fn;}
  },store,{
    ready:async()=>{unlocked++;},
    trigger:async n=>{played.push(n);},
    release:()=>{releases++;},
    addPoint(){}
  });
  const top = height<520 ? 16 : 30;
  const field = height-top-panel-Math.max(28,inset+12);
  function finger(type,x,y,id=1) {
    events[type]({type,pointerType:'touch',pointerId:id,button:0,clientX:x*width,clientY:top+y*field});
  }
  finger('pointerdown',0,.51);
  assert.equal(unlocked,1);
  finger('pointerdown',.27,.76,2);
  finger('pointermove',.15,.51);
  finger('pointercancel',.15,.51);
  finger('lostpointercapture',.15,.51);
  assert.deepEqual(played,[0]);
  assert.equal(releases,1);
  for (const [index,node] of nodes.entries()) {
    finger('pointerdown',node.x,node.y);
    finger('pointerup',node.x,node.y);
    assert.equal(played.at(-1),index);
  }
  assert.equal(played.length,9);
  detach();
  console.log('Touch OK',width,height);
}

const saved = JSON.parse(JSON.stringify(encodePatch(store.getState())));
const loaded = decodePatch(saved, i);
assert.deepEqual(loaded.clips, clips());
assert.deepEqual(loaded.levels, [35, 50]);
assert.deepEqual(loaded.layout, originalLayout);
assert.throws(() => decodePatch({...saved, bpm: 0}, i));
assert.throws(() => decodePatch({...saved, layout: []}, i));
console.log('Patch round trip and validation OK');
