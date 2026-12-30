import { clipProgress, nodes, voices } from './model.js';

const clamp = (value, min, max) => Math.min(max, Math.max(min, value));


export function mountField(canvas, store, instrument) {
  const ctx = canvas.getContext('2d');
  const listeners = new AbortController();
  const { signal } = listeners;
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const sky = document.createElement('canvas');
  const controls = document.querySelector('.console');
  const twinkles = [];
  const drifting = [];
  const seed = Math.floor(Math.random()*2147483646)+1;
  let fullHeight, top;
  let width = 0;
  let height = 0;
  let radius = 15;
  let position = null;
  let pointer = null;
  let frameId;

  function resize() {
    const rect = canvas.getBoundingClientRect();
    width = Math.max(1, rect.width);
    fullHeight = Math.max(1, rect.height);
    top = fullHeight < 520 ? 16 : width <= 720 ? 30 : fullHeight*.045 + 48;
    const bottom = parseFloat(window.getComputedStyle?.(controls).bottom) || 0;
    height = Math.max(1, fullHeight - top - controls.offsetHeight - Math.max(28, bottom + 12));
    const scale = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.round(width * scale);
    canvas.height = Math.round(fullHeight * scale);
    ctx.setTransform(scale, 0, 0, scale, 0, 0);
    sky.width = canvas.width;
    sky.height = canvas.height;
    const background = sky.getContext('2d');
    background.setTransform(scale, 0, 0, scale, 0, 0);
    drawSky(background, fullHeight);
    radius = width < 520 ? 13 : 17;
  }

  const observer = new ResizeObserver(resize);
  observer.observe(canvas);
  observer.observe(controls);
  resize();

  function pointerPoint(event) {
    const rect = canvas.getBoundingClientRect();
    return {
      x: clamp(event.clientX - rect.left, 0, width),
      y: clamp(event.clientY - rect.top - top, 0, height)
    };
  }

  function playCrossings(from, to) {
    const hits = [];
    const vx = to.x - from.x;
    const vy = to.y - from.y;
    const squared = vx * vx + vy * vy;
    nodes.forEach((node, index) => {
      const dx = node.x * width - from.x;
      const dy = node.y * height - from.y;
      const entry = squared > 0 ? clamp((dx * vx + dy * vy) / squared, 0, 1) : 0;
      if (!pointer.inside.has(index) && Math.hypot(dx - vx * entry, dy - vy * entry) <= radius + 9) {
        hits.push({ index, entry });
      }
    });
    hits.sort((a, b) => a.entry - b.entry);
    hits.forEach(hit => { void instrument.trigger(hit.index).catch(() => {}); });
    // Require a clear exit before rearming, even on a grazing pass.
    for (const hit of hits) pointer.inside.add(hit.index);
    for (const index of pointer.inside) {
      const node = nodes[index];
      if (Math.hypot(node.x * width - to.x, node.y * height - to.y) > radius + 15) {
        pointer.inside.delete(index);
      }
    }
  }

  canvas.addEventListener('pointerdown', event => {
    if (pointer || event.button !== 0) return;
    // Unlock Web Audio on the initial touch, even when the first note
    // is reached later in a pointermove event.
    void instrument.ready().catch(() => {});
    canvas.focus({ preventScroll: true });
    canvas.setPointerCapture(event.pointerId);
    position = pointerPoint(event);
    pointer = { id: event.pointerId, point: position, inside: new Set() };
    instrument.addPoint(position.x / width, position.y / height, true);
    playCrossings(position, position);
  }, { signal });

  canvas.addEventListener('pointermove', event => {
    if (!pointer || pointer.id !== event.pointerId) {
      if (!pointer && event.pointerType !== 'touch') position = pointerPoint(event);
      return;
    }
    const coalesced = event.getCoalescedEvents?.();
    for (const sample of coalesced?.length ? coalesced : [event]) {
      position = pointerPoint(sample);
      if (Math.hypot(position.x - pointer.point.x, position.y - pointer.point.y) < 1) continue;
      instrument.addPoint(position.x / width, position.y / height);
      playCrossings(pointer.point, position);
      pointer.point = position;
    }
  }, { signal });

  function endPointer(event) {
    if (pointer?.id !== event.pointerId) return;
    if (event.type === 'pointerup') {
      const end = pointerPoint(event);
      if (Math.hypot(end.x-pointer.point.x, end.y-pointer.point.y) >= 1) {
        instrument.addPoint(end.x / width, end.y / height);
        playCrossings(pointer.point, end);
      }
    }
    instrument.release('pointer');
    pointer = null;
    if (event.pointerType === 'touch') position = null;
  }

  canvas.addEventListener('pointerup', endPointer, { signal });
  canvas.addEventListener('pointercancel', endPointer, { signal });
  canvas.addEventListener('lostpointercapture', endPointer, { signal });
  canvas.addEventListener('pointerleave', () => { if (!pointer) position = null; }, { signal });

  function drawSky(bg, height) {
    twinkles.length = drifting.length = 0;
    let state = seed;
    const random = () => (state = state * 16807 % 2147483647) / 2147483647;
    bg.fillStyle = '#000000';
    bg.fillRect(0, 0, width, height);
    // A diffuse band of faint stars with brighter foreground stars.
    const band = x => height * (.78 - .6*x/width + .06*Math.sin(x/width*7));
    for (let i = 0; i < 95; i++) {
      const x = random()*width;
      const y = band(x) + (random()-.5)*height*.32;
      const r = Math.min(width,height)*(.06 + random()*.23);
      const cloud = bg.createRadialGradient(x,y,0,x,y,r);
      cloud.addColorStop(0, i%3 ? '#53535306' : '#53535304');
      cloud.addColorStop(1, '#36363600');
      bg.fillStyle = cloud;
      bg.fillRect(x-r,y-r,2*r,2*r);
    }
    const count = width*height/510;
    for (let i = 0; i < count; i++) {
      const x = random()*width;
      const dust = i < count*.48;
      const y = dust ? band(x)+(random()+random()+random()-1.5)*height*.26 : random()*height;
      const light = random() ** 6;
      const tint = ['#cacaca','#f1f1f1','#f4f4f4','#e9e9e9'][i%4];
      if (!dust && light > .06 && i % 2) {
        const depth = random();
        drifting.push({x,y,tint,depth,phase:random()*Math.PI*2});
        continue;
      }
      bg.globalAlpha = dust ? .14+light*.37 : .24+light*.55;
      bg.fillStyle = tint;
      bg.beginPath();
      bg.arc(x,y,(dust ? .29 : .45)+light*(dust ? .38 : .86),0,2*Math.PI);
      bg.fill();
      if (!dust && light > .74) {
        twinkles.push({x,y,tint,phase:random()*6.28,speed:.7+random()*1.5});
      }
    }
  }

  function shimmer(time) {
    ctx.save();
    if (reducedMotion.matches) time = 0;
    for (const {x,y,tint,depth,phase} of drifting) {
      const travel = time*(1.4+depth*depth*10);
      const dx = (x+travel)%width;
      const dy = (y+fullHeight-travel*.23%fullHeight)%fullHeight;
      ctx.globalAlpha = .22+.24*depth+.18*Math.sin(time*(1+depth)+phase);
      ctx.fillStyle = tint;
      ctx.beginPath();
      ctx.arc(dx,dy,.45+depth*.8,0,Math.PI*2);
      ctx.fill();
    }
    ctx.shadowBlur = 6;
    for (const star of twinkles) {
      const {x,y,tint,phase,speed} = star;
      ctx.globalAlpha = reducedMotion.matches ? .4 : .44+.36*Math.sin(phase+time*speed);
      ctx.shadowColor = ctx.fillStyle = tint;
      ctx.fillRect(x-2.6,y-.4,5.2,.8);
      ctx.fillRect(x-.4,y-2.6,.8,5.2);
    }
    ctx.restore();
  }

  function trace(points, color, alpha) {
    if (!points?.length || alpha <= 0) return;
    ctx.globalAlpha = alpha;
    ctx.lineWidth = width < 520 ? 2 : 2.45;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = color;
    ctx.beginPath();
    points.forEach((point, index) => {
      const x = point.x * width;
      const y = point.y * height;
      if (point.beginsStroke || index === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.stroke();
    ctx.globalAlpha = 1;
  }

  function marker(points, localTick, color, alpha) {
    if (!points?.length || localTick < points[0].tick) return;
    const next = points.findIndex(point => point.tick > localTick);
    const last = next === -1 ? points.at(-1) : points[next - 1];
    const following = next === -1 ? null : points[next];
    const blend = following && !following.beginsStroke
      ? (localTick - last.tick) / (following.tick - last.tick)
      : 0;
    const x = (last.x + ((following?.x ?? last.x) - last.x) * blend) * width;
    const y = (last.y + ((following?.y ?? last.y) - last.y) * blend) * height;
    ctx.globalAlpha = alpha;
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(x, y, 5, 0, Math.PI * 2);
    ctx.fill();
    ctx.lineWidth = 1;
    ctx.strokeStyle = color;
    ctx.beginPath();
    ctx.arc(x, y, 9.5, 0, Math.PI * 2);
    ctx.stroke();
    ctx.globalAlpha = 1;
  }

  function crosshair(x, y) {
    ctx.save();
    ctx.translate(x, y);
    const gap = radius + 7;
    for (const extent of [width-x, fullHeight-top-y, x, top+y]) {
      if (extent > gap) {
        const fade = ctx.createLinearGradient(gap, 0, extent, 0);
        fade.addColorStop(0, '#ffffff86');
        fade.addColorStop(1, '#ffffff1a');
        ctx.fillStyle = fade;
        ctx.fillRect(gap, -.5, extent-gap, 1);
        ctx.fillStyle = '#ffffffce';
        ctx.fillRect(gap, -.75, Math.min(9, extent-gap), 1.5);
      }
      ctx.rotate(Math.PI/2);
    }
    ctx.restore();
  }

  function anchors(state, now) {
    nodes.forEach((node, index) => {
      const x = node.x * width;
      const y = node.y * height;
      const hover = position && Math.hypot(position.x - x, position.y - y) < radius + 9;
      if (hover) crosshair(x, y);
      const hit = instrument.hits[index];
      const age = now - hit.time;
      const intensity = age >= 0 && age < .48 ? Math.exp(-age * 6) : 0;
      const tint = intensity ? voices[hit.voice].color : '#e5e5e5';
      const pulse = reducedMotion.matches ? 0 : intensity;
      ctx.save();
      ctx.translate(x,y);
      // Four open registration marks frame a luminous diamond.
      const offset = radius - (hover ? 4 : 1) + pulse*4;
      ctx.strokeStyle = tint;
      ctx.lineWidth = hover || intensity ? 1.8 : 1.2;
      ctx.globalAlpha = hover || intensity ? 1 : .72;
      ctx.beginPath();
      for (let i=0; i<4; i++) {
        ctx.moveTo(-offset,-offset+6);
        ctx.lineTo(-offset,-offset);
        ctx.lineTo(-offset+6,-offset);
        ctx.rotate(Math.PI/2);
      }
      ctx.stroke();
      ctx.globalAlpha = 1;
      if (state.selected === 0 ? node.accent : node.home) {
        ctx.fillStyle = tint;
        ctx.fillRect(-6, -offset-5, 12, 2);
      }
      ctx.rotate(Math.PI/4);
      ctx.shadowColor = tint;
      ctx.shadowBlur = 10 + pulse*14;
      ctx.fillStyle = tint;
      const half = (hover ? 5 : 4) + pulse*4;
      ctx.fillRect(-half,-half,2*half,2*half);
      ctx.fillRect(-half,-half,2*half,2*half);
      ctx.restore();
    });
  }

  function render(time) {
    ctx.clearRect(0, 0, width, fullHeight);
    ctx.drawImage(sky, 0, 0, width, fullHeight);
    shimmer(time/1000);

    const state = store.getState();
    const length = instrument.loopLength();
    const tick = instrument.ticksNow();
    ctx.save();
    ctx.translate(0,top);
    const currentTake = instrument.take();
    const localTick = clipProgress(tick, length);
    const now = instrument.now();

    state.clips.forEach((clip, voice) => {
      if (!clip) return;
      const replacing = currentTake?.voice === voice && tick >= currentTake.start && currentTake.events.length;
      const alpha = state.muted[voice] || replacing ? .25 : .92;
      trace(clip.points, voices[voice].color, alpha);
      if (replacing) trace(currentTake.keptPoints, voices[voice].color, state.muted[voice] ? .25 : .92);

    });

    if (currentTake) trace(currentTake.points, voices[currentTake.voice].color, 1);
    const preview = instrument.preview();
    if (!currentTake && preview.age < 2) {
      trace(preview.points, voices[state.selected].color, Math.min(.38, (2 - preview.age) * .38));
    }

    anchors(state, now);
    if (state.playing) state.clips.forEach((clip, voice) => {
      if (!clip || (currentTake?.voice === voice && !currentTake.partial && tick >= currentTake.start)) return;
      marker(clip.points, localTick, voices[voice].color, state.muted[voice] ? .25 : 1);
    });
    ctx.restore();
    frameId = requestAnimationFrame(render);
  }

  frameId = requestAnimationFrame(render);
  return () => {
    observer.disconnect();
    listeners.abort();
    cancelAnimationFrame(frameId);
  };
}
