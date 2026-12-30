import React, { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { createRoot } from 'react-dom/client';
import Panel from './Panel.jsx';
import { createStore, nodes, setLayout } from './model.js';
import { encodePatch, decodePatch } from './patch.js';
import { createInstrument } from './audio.js';
import { mountField } from './canvas.js';
import './style.css';

const store = createStore();
const instrument = createInstrument(store);

async function playOrStop() {
  if (store.getState().playing) {
    instrument.stop();
    return;
  }
  await instrument.ready();
  instrument.start();
}

async function record() {
  const current = store.getState().recording;
  if (current?.closed) return;
  await instrument.ready();
  instrument.beginTake();
}

function handleShortcut(event) {
  if (event.ctrlKey || event.metaKey || event.altKey || event.repeat) return;
  if (event.target.closest('input, textarea, select, [contenteditable="true"]')) return;
  if (event.code === 'Space') {
    if (event.target.closest('button')) return;
    event.preventDefault();
    void playOrStop().catch(() => {});
    return;
  }

  const index = nodes.findIndex(node => event.code === 'Key' + node.key);
  if (index >= 0) {
    event.preventDefault();
    void instrument.trigger(index, { viaKeyboard: true }).catch(() => {});
    return;
  }
  if (event.code === 'KeyR') {
    event.preventDefault();
    void record().catch(() => {});
  }

  if (event.code === 'Digit1' || event.code === 'Digit2') {
    if (store.getState().recording) return;
    store.dispatch({ type: 'voice.select', voice: Number(event.code.at(-1)) - 1 });
  }
}

function Field() {
  const canvas = useRef(null);
  useEffect(() => mountField(canvas.current, store, instrument), []);

  return (
    <section className="field" aria-label="Лаборатория «Зонд»">
      <canvas ref={canvas} tabIndex={0} aria-label="Поле нот. Проведи указателем между нотами или используй клавиши A S D F G H J K." />
    </section>
  );
}

function App() {
  const state = useSyncExternalStore(store.subscribe, store.getState);
  const [waiting, setWaiting] = useState(false);
  useEffect(() => {
    let frame;
    function checkStart() {
      const pending = Boolean(state.recording && instrument.ticksNow() < state.recording.start);
      setWaiting(pending);
      if (pending) frame = requestAnimationFrame(checkStart);
    }
    checkStart();
    return () => cancelAnimationFrame(frame);
  }, [state.recording]);
  const [notice, setNotice] = useState('');
  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(''), 3500);
    return () => clearTimeout(timer);
  }, [notice]);
  const fileInput = useRef(null);

  useEffect(() => {
    window.addEventListener('keydown', handleShortcut);
    const keyUp = event => instrument.release(nodes.findIndex(n => event.code === 'Key' + n.key));
    const blur = () => instrument.release();
    window.addEventListener('keyup', keyUp);
    window.addEventListener('blur', blur);
    return () => {
      window.removeEventListener('keydown', handleShortcut);
      window.removeEventListener('keyup', keyUp);
      window.removeEventListener('blur', blur);
    };
  }, []);

  const setTempo = value => instrument.setTempo(Math.max(50, Math.min(160, value)));

  function downloadPatch() {
    const patch = encodePatch(store.getState());
    const blob = new Blob([JSON.stringify(patch)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = 'zond-patch.json';
    document.body.append(anchor);
    anchor.click();
    anchor.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  async function importPatch(event) {
    const file = event.target.files[0];
    event.target.value = '';
    if (!file) return;
    try {
      if (file.size > 5_000_000) throw new Error('size');
      const { bpm, muted, levels, clips, layout } = decodePatch(JSON.parse(await file.text()), instrument);
      instrument.stop();
      setLayout(layout);
      instrument.setTempo(bpm);
      clips.forEach((clip, voice) => {
        store.dispatch({ type: 'clip.write', voice, clip });
        instrument.setLevel(voice, levels[voice]);
        if (store.getState().muted[voice] !== muted[voice]) instrument.toggleMute(voice);
      });
      setNotice('Патч открыт');
    } catch {
      setNotice('Не удалось открыть патч');
    }
  }

  return (
    <main className="shell">
      <Field />

      <input ref={fileInput} type="file" accept=".json,application/json" hidden onChange={importPatch} />
      <Panel state={state} store={store} instrument={instrument} waiting={waiting}
        setTempo={setTempo} open={() => fileInput.current.click()} save={downloadPatch}
        play={() => void playOrStop().catch(() => {})}
        record={() => void record().catch(() => {})} />
      {(state.error || notice) && <p className="notice" role="status">{state.error || notice}</p>}

    </main>
  );
}

createRoot(document.getElementById('root')).render(<App />);
