// Sound playback. Browsers only allow sound after the first tap, click or key press, so
// everything starts there: the music of the menus, then the announcer and then the crowd.
(function (root) {
  'use strict';

  // The music and the crowd are equally loud (about -13.5 LUFS); the announcer is above.
  const VOICE = 0.85;
  const CROWD = 0.55;
  const MUSIC = 0.7;
  const MUSIC_UNDER = 0.25;   // while the announcer speaks, so the name can be heard
  const VOICE_DELAY = 1;      // s of music before the announcer
  const AFTER_VOICE = 2.75;   // s from the start of the announcer to the end of the name
  const MUSIC_LEAD = 1.5;     // s from the end of the name to the crowd
  const FADE = 0.35;          // s to silence a sound

  function createAudio({ Synth = root.Synth, target = root } = {}) {
    const Context = target.AudioContext || target.webkitAudioContext;
    let context = null, started = false;
    let inMenu = true;
    let music = null, reaction = null, intro = [];
    // While the announcer speaks, from one to the other, the music stays under.
    let nameStarts = 0, nameEnds = 0;
    const buffers = {};

    function buffer(name) {
      if (!buffers[name]) {
        const { rate, samples } = Synth.render(name);
        buffers[name] = context.createBuffer(1, samples.length, rate);
        buffers[name].getChannelData(0).set(samples);
      }
      return buffers[name];
    }

    function play(name, volume, at = context.currentTime, loop = false) {
      const source = context.createBufferSource(), gain = context.createGain();
      source.buffer = buffer(name);
      source.loop = loop;
      gain.gain.value = volume;
      source.connect(gain).connect(context.destination);
      source.start(at);
      return { source, gain, ends: at + source.buffer.duration };
    }

    function silence(sound) {
      if (!sound) return;
      const { source, gain } = sound, now = context.currentTime;
      gain.gain.cancelScheduledValues(now);
      gain.gain.setValueAtTime(gain.gain.value, now);
      gain.gain.linearRampToValueAtTime(0, now + FADE);
      source.stop(now + FADE);
    }

    // The tune from its start. In the intro it makes room for the announcer: it goes
    // down as the name starts and comes back up as it ends.
    function startMusic() {
      const now = context.currentTime;
      music = play('music', 0, now, true);
      const level = music.gain.gain;
      level.setValueAtTime(0, now);
      if (now >= nameEnds - FADE) {
        level.linearRampToValueAtTime(MUSIC, now + 0.3);
        return;
      }
      if (now < nameStarts - FADE) {
        level.linearRampToValueAtTime(MUSIC, Math.min(now + 0.3, nameStarts - FADE));
        level.setValueAtTime(MUSIC, nameStarts - FADE);
        level.linearRampToValueAtTime(MUSIC_UNDER, nameStarts);
      } else {
        level.linearRampToValueAtTime(MUSIC_UNDER, Math.min(now + 0.3, nameEnds - FADE));
      }
      level.setValueAtTime(MUSIC_UNDER, nameEnds - FADE);
      level.linearRampToValueAtTime(MUSIC, nameEnds + 0.2);
    }

    function begin() {
      started = true;
      if (inMenu) buffer('music'); // made ahead, so that it does not delay the voice
      const start = context.currentTime + 0.1;
      nameStarts = start + VOICE_DELAY;
      nameEnds = nameStarts + AFTER_VOICE;
      const crowd = play('cheer', CROWD, nameEnds + MUSIC_LEAD);
      intro = [play('voice', VOICE, nameStarts), crowd];
      if (inMenu) startMusic();
    }

    // Must run inside a user gesture.
    function unlock() {
      if (!Context) return;
      try {
        if (!context) context = new Context();
        if (context.state !== 'running') {
          const resumed = context.resume();
          if (resumed) resumed.catch(() => {});
        }
        if (!started) begin();
      } catch (_) {} // the game goes on without sound
    }

    // The music belongs to the menus: it stops, along with the intro, when a competition
    // starts, and plays again from the top back in the menus.
    function menu(shown) {
      if (shown === inMenu) return;
      inMenu = shown;
      if (!started) return;
      if (shown) {
        startMusic();
        return;
      }
      intro.forEach(silence);
      intro = [];
      nameStarts = nameEnds = 0;
      silence(music);
      music = null;
    }

    // The crowd's answer to the final table: 'win' cheers, anything else boos and
    // null silences it.
    function react(outcome) {
      if (!started) return;
      silence(reaction);
      reaction = outcome ? play(outcome === 'win' ? 'cheer' : 'boo', CROWD) : null;
    }

    // Silence while the page is in the background.
    function hide(hidden) {
      if (!context) return;
      const done = hidden ? context.suspend() : context.resume();
      if (done) done.catch(() => {});
    }

    // Phones count the end of a touch as a gesture; computers, the press.
    for (const type of ['pointerdown', 'pointerup', 'touchend', 'keydown']) {
      target.addEventListener(type, unlock, true);
    }
    if (target.document) {
      target.document.addEventListener('visibilitychange', () => hide(target.document.hidden));
    }

    return { unlock, menu, react, hide };
  }

  const api = { createAudio, VOICE_DELAY, AFTER_VOICE, MUSIC_LEAD };
  if (typeof module !== 'undefined') module.exports = api;
  else root.Sound = api;
})(this);
