// Both live input and loop automation use Tone's audio clock.
export function createSignals(ctx) {
  const limiter = ctx.createDynamicsCompressor();
  limiter.threshold.value = -9;
  limiter.ratio.value = 12;
  limiter.connect(ctx.destination);
  const channels = [-.15, .15].map(pan => {
    const channel = ctx.createGain();
    const stereo = ctx.createStereoPanner();
    stereo.pan.value = pan;
    channel.connect(stereo).connect(limiter);
    return channel;
  });
  const noise = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * .025), ctx.sampleRate);
  const samples = noise.getChannelData(0);
  for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1;

  function ping(index, hz, time, accent) {
    const burst = ctx.createBufferSource();
    burst.buffer = noise;
    const band = ctx.createBiquadFilter();
    band.type = 'bandpass';
    band.frequency.value = accent ? 950 + index * 110 : 2200 + index * 390;
    band.Q.value = 1.6;
    const click = ctx.createGain();
    click.gain.setValueAtTime(accent ? .54 : .45, time);
    click.gain.exponentialRampToValueAtTime(.0001, time + .019);
    burst.connect(band).connect(click).connect(channels[0]);
    burst.start(time);
    const tone = ctx.createOscillator();
    const tail = accent ? .115 : .047;
    tone.frequency.value = accent ? hz * 1.4 : hz * 4;
    if (accent) {
      tone.frequency.setValueAtTime(hz * 1.4, time + .003);
      tone.frequency.exponentialRampToValueAtTime(hz * .65, time + .045);
    }
    const body = ctx.createGain();
    body.gain.setValueAtTime(accent ? .24 : .068, time + .003);
    body.gain.exponentialRampToValueAtTime(.0001, time + tail);
    tone.connect(body).connect(channels[0]);
    tone.start(time + .003);
    tone.stop(time + tail + .001);
  }

  function carrier() {
    const source = ctx.createOscillator();
    source.type = 'sawtooth';
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.Q.value = -3;
    const envelope = ctx.createGain();
    envelope.gain.value = 0;
    source.connect(filter).connect(envelope).connect(channels[1]);
    const delay = ctx.createDelay();
    delay.delayTime.value = .092;
    const wet = ctx.createGain();
    wet.gain.value = .13;
    envelope.connect(delay).connect(wet).connect(channels[1]);
    source.start();
    let active = false;
    let frequency = 440;
    let height = .5;
    function move(y, time) {
      height = y;
      const cutoff = Math.min(9500, frequency * .95 * 19 ** (1-y));
      filter.frequency.setTargetAtTime(cutoff, time, .023);
    }
    function note(hz, time) {
      frequency = hz;
      if (active) source.frequency.setTargetAtTime(hz, time, .008);
      else {
        source.frequency.setValueAtTime(hz, time);
        envelope.gain.setTargetAtTime(.125, time, .012);
      }
      active = true;
      move(height, time);
    }
    function release(time) {
      envelope.gain.setTargetAtTime(0, time, .036);
      active = false;
    }
    function reset(time) {
      for (const param of [source.frequency, filter.frequency, envelope.gain]) {
        param.cancelScheduledValues(time);
      }
      release(time);
    }
    return { move, note, release, reset };
  }
  return {
    ping, live: carrier(), loop: carrier(),
    level(index, value) {
      channels[index].gain.setTargetAtTime(value / 50, ctx.currentTime, .005);
    }
  };
}
