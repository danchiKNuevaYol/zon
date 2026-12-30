import { createSignals } from './signals.js';
import * as tone from 'tone';
import { BEATS_PER_LOOP, TAIL_START, SUBDIVISIONS, nodes, pitchAt } from './model.js';

export function createInstrument(store, Tone = tone) {
  const { getState, dispatch } = store;
  const hits = nodes.map(() => ({ time: -Infinity, voice: 0 }));
  const idlePreview = [];
  let graph;
  let opening;
  let transport;
  let take;
  let commitTimer;
  let previewStart = 0;
  let nextStartTime = 0;

  const loopLength = () => (transport?.PPQ ?? 192) * BEATS_PER_LOOP;
  const step = () => (transport?.PPQ ?? 192) / SUBDIVISIONS;
  const clock = () => Tone.immediate();
  function ticksNow() {
    if (!transport || !getState().playing || clock() < nextStartTime) return 0;
    return transport.getTicksAtTime(clock());
  }

  function updateLevel(voice) {
    const {muted, levels} = getState();
    graph?.level(voice, muted[voice] ? 0 : levels[voice]);
  }

  async function ready() {
    if (graph && Tone.getContext().state === 'running') return;
    if (opening) return opening;
    opening = (async () => {
      await Tone.start();
      if (graph) return;

      transport = Tone.getTransport();
      transport.bpm.value = getState().bpm;
      graph = createSignals(Tone.getContext().rawContext);
      [0,1].forEach(updateLevel);
      transport.scheduleRepeat(runStep, '64n');
      dispatch({ type: 'error.set', error: '' });
    })();
    try {
      await opening;
    } catch (error) {
      dispatch({ type: 'error.set', error: 'Браузер не включил звук. Нажми «Пуск» ещё раз.' });
      throw error;
    } finally {
      opening = undefined;
    }
  }

  let owner = null;
  let lastPoint = { x: .5, y: .5 };
  function sound(index, voice, time, carrier = graph.loop) {
    const hz = Tone.Frequency(pitchAt(index, voice)).toFrequency();
    if (voice === 0) graph.ping(index, hz, time, nodes[index].accent);
    else carrier.note(hz, time);
    hits[index] = { time, voice };
  }

  function release(input = owner) {
    if (owner === null || input !== owner) return;
    owner = null;
    graph?.live.release(clock() + .009);
    const tick = captureTick();
    if (tick !== null && take.voice === 1) {
      take.points.push({ ...lastPoint, tick, endsStroke: true });
    }
  }

  function makeClip(inputEvents, inputPoints) {
    const events = [...inputEvents].sort((a, b) => a.tick - b.tick);
    const points = [...inputPoints].sort((a, b) => a.tick - b.tick);
    const byStep = new Map();
    const actions = points.map(({tick,y,beginsStroke,endsStroke}) =>
      ({tick,y,beginsStroke,endsStroke}));
    actions.push(...events.map(({tick,node}) => ({tick,node})));
    // Even a tap shorter than one audio quantum must end after its attack.
    actions.sort((a,b) => a.tick - b.tick || Number(!!a.endsStroke) - Number(!!b.endsStroke));
    for (const event of actions) {
      const slot = Math.min(BEATS_PER_LOOP * SUBDIVISIONS - 1, Math.floor(event.tick / step()));
      if (!byStep.has(slot)) byStep.set(slot, []);
      byStep.get(slot).push(event);
    }
    return { events, points, byStep };
  }

  function mergeTake(draft) {
    if (!draft.events.length) return null;
    return makeClip(
      [...draft.keptEvents, ...draft.events],
      [...draft.keptPoints, ...draft.points]
    );
  }

  function finishTake() {
    if (!take) return;
    clearTimeout(commitTimer);
    if (take.voice === 1) release();
    if (take.events.length) {
      dispatch({ type: 'clip.write', voice: take.voice, clip: mergeTake(take) });
    }
    take = null;
    dispatch({ type: 'record.set', recording: null });
  }

  function runStep(time) {
    const absoluteStep = Math.round(transport.getTicksAtTime(time) / step());
    const absoluteTick = absoluteStep * step();

    const endingTake = take && absoluteTick >= take.end ? take : null;

    // Transport supplies future audio times. Keep recording until the same
    // boundary reaches the performer, while preparing the next pass in advance.
    if (endingTake && endingTake.scheduledClip === undefined) {
      endingTake.scheduledClip = mergeTake(endingTake);
      function commitOnBoundary() {
        if (take !== endingTake) return;
        const remaining = time - clock();
        if (remaining > 0) commitTimer = setTimeout(commitOnBoundary, Math.ceil(remaining * 1000));
        else finishTake();
      }
      commitTimer = setTimeout(commitOnBoundary, Math.max(0, (time - clock()) * 1000));
    }

    const slot = absoluteStep % (BEATS_PER_LOOP * SUBDIVISIONS);
    if (slot === 0) graph.loop.release(time);
    const secondsPerTick = 60 / transport.bpm.getValueAtTime(time) / transport.PPQ;
    getState().clips.forEach((existingClip, voice) => {
      if (take?.voice === voice && !take.partial && absoluteTick >= take.start && !endingTake) return;
      const clip = endingTake?.voice === voice ? endingTake.scheduledClip ?? existingClip : existingClip;
      if (!clip) return;
      for (const event of clip.byStep.get(slot) ?? []) {
        const offset = (event.tick - slot * step()) * secondsPerTick;
        const at = time + Math.max(0, offset);
        if (event.node !== undefined) sound(event.node, voice, at);
        else if (voice === 1) {
          if (event.beginsStroke || event.endsStroke) graph.loop.release(at);
          if (!event.endsStroke) graph.loop.move(event.y, at);
        }
      }
    });
  }

  function start() {
    if (getState().playing) return;
    nextStartTime = clock() + .06;
    transport.start(nextStartTime, 0);
    dispatch({ type: 'transport.play', playing: true });
  }

  function stop() {
    release();
    graph?.loop.reset(clock());
    graph?.live.reset(clock());
    if (!transport || !getState().playing) return;
    const stoppedAt = ticksNow();
    transport.stop(clock());

    if (take?.partial && stoppedAt < take.end) {
      clearTimeout(commitTimer);
      take = null;
      dispatch({ type: 'record.set', recording: null });
    } else finishTake();
    dispatch({ type: 'transport.play', playing: false });
  }

  function beginTake() {
    if (take) {
      if (ticksNow() < take.start) {
        take = null;
        dispatch({ type: 'record.set', recording: null });
      } else {
        release();
        take.closed = true;
        dispatch({ type: 'record.set', recording: { voice: take.voice, start: take.start, closed: true } });
      }
      return;
    }

    const { selected, playing } = getState();
    const length = loopLength();
    const previous = getState().clips[selected];
    const offset = previous && getState().punch ? TAIL_START * length / BEATS_PER_LOOP : 0;
    const now = playing ? ticksNow() : 0;
    let cycle = Math.floor(now / length) * length;
    // Leave room for the audio scheduler when arming during playback.
    if (playing && cycle + offset <= now + transport.PPQ * getState().bpm / 60 * .15) cycle += length;
    const next = cycle + offset;
    const keptEvents = previous?.events.filter(e => e.tick < offset) ?? [];
    const keptPoints = previous?.points.filter(p => p.tick < offset) ?? [];
    const last = keptPoints.at(-1);
    if (selected === 1 && last && !last.endsStroke) {
      keptPoints.push({ x: last.x, y: last.y, tick: offset - .0001, endsStroke: true });
    }
    take = { voice: selected, start: next, partial: offset > 0, end: cycle + length, cycle,
      keptEvents, keptPoints, points: [], events: [], closed: false };
    dispatch({ type: 'record.set', recording: { voice: selected, start: next, closed: false } });
    if (!playing) start();
  }

  function captureTick() {
    if (!take || take.closed || clock() < nextStartTime) return null;
    const now = ticksNow();
    return now >= take.start && now < take.end ? now - take.cycle : null;
  }

  function addPoint(x, y, beginsStroke = false) {
    lastPoint = {x,y};
    if (owner === 'pointer') graph?.live.move(y, clock() + .009);
    const tick = captureTick();
    if (tick !== null) {
      take.points.push({ x, y, tick, beginsStroke: beginsStroke || !take.points.length });
      return;
    }
    if (take) return;
    if (beginsStroke) {
      idlePreview.length = 0;
      previewStart = clock();
    }
    idlePreview.push({ x, y, tick: clock(), beginsStroke });
    if (idlePreview.length > 420) idlePreview.splice(0, idlePreview.length - 420);
  }

  async function trigger(index, { viaKeyboard = false } = {}) {
    const voice = take?.voice ?? getState().selected;
    const input = viaKeyboard ? index : 'pointer';
    const beginning = owner === null;
    if (voice === 1) owner = input;
    if (viaKeyboard) lastPoint = { x: nodes[index].x, y: nodes[index].y };
    if (!graph || Tone.getContext().state !== 'running') await ready();
    if (voice === 1 && owner !== input) return;
    const at = clock() + .009;
    if (voice === 1) graph.live.move(lastPoint.y, at);
    sound(index, voice, at, graph.live);
    const tick = captureTick();
    if (tick === null) return;
    take.events.push({ node: index, tick });
    if (viaKeyboard || !take.points.length) {
      take.points.push({ ...lastPoint, tick, beginsStroke: !take.points.length || (voice === 1 && beginning) });
    }
  }

  let previousLoop = getState().clips[1];
  store.subscribe(() => {
    if (getState().selected !== 1) release();
    const loop = getState().clips[1];
    if (previousLoop && !loop) graph?.loop.reset(clock());
    previousLoop = loop;
  });

  return {
    ready, start, stop, beginTake, trigger, release, addPoint, makeClip, hits, take: () => take, ticksNow, loopLength,
    preview: () => ({ points: idlePreview, age: clock() - previewStart }),
    now: clock,
    setTempo(value) {
      dispatch({ type: 'tempo.set', bpm: value });
      if (transport) transport.bpm.value = value;
    },
    setLevel(voice, value) {
      dispatch({type:'voice.level',voice,value});
      updateLevel(voice);
    },
    toggleMute(voice) {
      dispatch({ type: 'voice.mute', voice });
      updateLevel(voice);
    }
  };
}
