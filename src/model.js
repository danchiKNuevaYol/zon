export const BEATS_PER_LOOP = 8;
export const TAIL_START = BEATS_PER_LOOP - 2;
export const SUBDIVISIONS = 16;

export const voices = [
  { title: 'Пинг', color: '#E5E8ED', octave: 0 },
  { title: 'Несущая', color: '#6485FF', octave: 1 }
];

export const nodes = [
  { key: 'A', accent: true, home: true, pitch: 'C', x: .15, y: .51 },
  { key: 'S', pitch: 'D', x: .26, y: .25 },
  { key: 'D', pitch: 'E', x: .27, y: .76 },
  { key: 'F', accent: true, pitch: 'G', x: .42, y: .57 },
  { key: 'G', pitch: 'A', x: .54, y: .22 },
  { key: 'H', pitch: 'C', x: .63, y: .72, upper: true },
  { key: 'J', pitch: 'D', x: .77, y: .42, upper: true },
  { key: 'K', pitch: 'E', x: .88, y: .65, upper: true }
];

export const originalLayout = nodes.map(({ x, y }) => ({ x, y }));

export function setLayout(layout) {
  nodes.forEach((node, i) => {
    node.x = layout[i].x;
    node.y = layout[i].y;
  });
}

// Sample the open space between beacons, keeping beacons separated for touch input.
export function newLayout() {
  const points = [];
  while (points.length < nodes.length) {
    let best, distance = -1;
    for (let i = 0; i < 80; i++) {
      const x = .1 + Math.random() * .8;
      const y = .09 + Math.random() * .8;
      const gap = Math.min(...points.map(p => Math.hypot(x - p.x, y - p.y)));
      if (gap > distance) {
        best = { x, y };
        distance = gap;
      }
      if (gap > .29) break;
    }
    points.push(best);
  }
  return points;
}

setLayout(newLayout());

export function pitchAt(index, voice) {
  const node = nodes[index];
  return node.pitch + (3 + voices[voice].octave + Number(Boolean(node.upper)));
}

export function clipProgress(tick, loopLength) {
  return ((tick % loopLength) + loopLength) % loopLength;
}

function reducer(state, action) {
  switch (action.type) {
    case 'punch.set':
      return { ...state, punch: action.enabled && Boolean(state.clips[state.selected]) };
    case 'voice.select':
      return { ...state, selected: action.voice, punch: false };
    case 'voice.level':
      return { ...state, levels: state.levels.map((v,i) => i === action.voice ? action.value : v) };
    case 'voice.mute':
      return { ...state, muted: state.muted.map((muted, index) => index === action.voice ? !muted : muted) };
    case 'clip.write':
      return { ...state, punch: false, clips: state.clips.map((clip, index) => index === action.voice ? action.clip : clip) };
    case 'record.set':
      return { ...state, recording: action.recording };
    case 'transport.play':
      return { ...state, playing: action.playing };
    case 'tempo.set':
      return { ...state, bpm: action.bpm };
    case 'error.set':
      return { ...state, error: action.error };
    default:
      return state;
  }
}

export function createStore() {
  let state = {
    selected: 0,
    punch: false,
    clips: [null, null],
    muted: [false, false],
    levels: [50, 50],
    bpm: 84,
    playing: false,
    recording: null,
    error: ''
  };
  const listeners = new Set();

  return {
    getState: () => state,
    dispatch(action) {
      state = reducer(state, action);
      listeners.forEach(listener => listener());
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    }
  };
}
