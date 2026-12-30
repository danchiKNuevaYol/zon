import { nodes, originalLayout } from './model.js';

export function encodePatch({ bpm, clips, muted, levels }) {
  return {
    format: 1, bpm, muted, levels,
    layout: nodes.map(({x, y}) => ({x, y})),
    clips: clips.map(clip => clip ? { events: clip.events, points: clip.points } : null)
  };
}

// Validate both voices before changing playback or the current map.
export function decodePatch(patch, instrument) {
  const limit = instrument.loopLength();
  const within = (value, max) => Number.isFinite(value) && value >= 0 && value <= max;
  const validTick = tick => within(tick, limit) && tick < limit;
  if (patch.format !== 1 || !Number.isInteger(patch.bpm) || patch.bpm < 50 || patch.bpm > 160 ||
      !Array.isArray(patch.clips) || patch.clips.length !== 2 ||
      !Array.isArray(patch.muted) || patch.muted.length !== 2 ||
      patch.muted.some(mute => typeof mute !== 'boolean')) throw new Error('patch');
  const levels = patch.levels ?? [50,50];
  if (!Array.isArray(levels) || levels.length !== 2 || levels.some(v => !within(v,100))) throw new Error('levels');
  const clips = patch.clips.map(clip => {
    if (clip === null) return null;
    if (!Array.isArray(clip.events) || !Array.isArray(clip.points) ||
        clip.events.some(item => !item || !validTick(item.tick) || !Number.isInteger(item.node) || !within(item.node, nodes.length - 1)) ||
        clip.points.some(point => !point || !validTick(point.tick) || !within(point.x, 1) || !within(point.y, 1))) throw new Error('clip');
    return instrument.makeClip(clip.events, clip.points);
  });
  const layout = patch.layout ?? originalLayout;
  if (!Array.isArray(layout) || layout.length !== nodes.length ||
      layout.some(p => !p || !within(p.x, 1) || !within(p.y, 1))) throw new Error('layout');
  return { bpm: patch.bpm, muted: patch.muted, levels, clips, layout };
}
