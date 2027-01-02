// 달 탐사 교신: 1969년 아폴로 11호의 실제 음성(NASA 공개 녹음)을 장면에 맞춰 들려주고 한국어 자막을 띄움
//  - 기다리는 교신은 차례로, 급한 교신(착륙·첫발)은 앞의 것을 끊고 바로
//  - 교신 사이에는 우주선 안의 낮은 웅웅거림과 희미한 무전 잡음이 깔림
export class Radio {
  constructor(sound, box, clips, base = 'audio/') {
    this.s = sound; this.box = box; this.clips = clips; this.base = base;
    this.buf = {}; this.done = new Set(); this.queue = []; this.now = null; this.last = -9; this.amb = null;
  }
  // 미리 내려받기 (달 탐사를 시작할 때만). 아직 못 받은 교신은 틀 때 다시 받음
  preload() { for (const k in this.clips) this.load(this.clips[k].file); }
  load(file) {
    return this.buf[file] || (this.buf[file] = fetch(this.base + file).then(r => { if (!r.ok) throw new Error(r.status); return r.arrayBuffer(); }).catch(e => { console.warn('교신 음성을 받지 못함: ' + file, e); delete this.buf[file]; return null; }));
  }
  async decoded(file) {
    let b = await this.load(file);
    if (b instanceof ArrayBuffer) { b = await this.s.ctx.decodeAudioData(b.slice(0)).catch(e => { console.warn('교신 음성을 풀지 못함: ' + file, e); return null; }); if (b) this.buf[file] = b; }
    return b && b.duration > 0 ? b : null;
  }
  reset() { this.stop(); this.done.clear(); this.queue = []; this.hush(); }
  // once: 한 비행에 한 번만
  play(key) {
    const c = this.clips[key]; if (!c || this.done.has(key)) return; this.done.add(key);
    if (c.now) { this.queue = []; this.stop(); } 
    this.queue.push({ key, c, at: performance.now() });
  }
  playing(key) { return !!(this.now && this.now.key === key) || this.queue.some(q => q.key === key); }
  stop() { const n = this.now; this.now = null; this.box.hidden = true; if (n && n.src) { try { n.g.gain.setTargetAtTime(0, this.s.ctx.currentTime, 0.06); n.src.stop(this.s.ctx.currentTime + 0.25); } catch (e) { /* 이미 끝남 */ } } }
  caption(l) {
    this.box.classList.toggle('top', !!(this.now && this.now.c.top)); this.box.innerHTML = ''; if (!l) { this.box.hidden = true; return; }
    const b = document.createElement('b'), p = document.createElement('p'), i = document.createElement('small');
    b.textContent = '📻 ' + l[1]; p.textContent = l[2]; i.textContent = l[3] || ''; this.box.append(b, p, i); this.box.hidden = false;
  }
  async start(q) {
    const n = this.now = { key: q.key, c: q.c, t: 0, i: -1 };
    // 받는 데 오래 걸리면 자막부터 시작하고, 소리는 받는 대로 이어서 틂
    await Promise.race([this.voice(n), new Promise(r => setTimeout(r, 2500))]);
    n.ready = true;
  }
  // 지금 교신의 소리를 자막과 같은 자리에서 틂 (소리를 껐다가 켰을 때도)
  async voice(n) {
    if (!this.s.ctx || !this.s.on || n.src || n.busy) return; n.busy = true;
    const b = await this.decoded(n.c.file).catch(() => null); n.busy = false;
    if (!b) { n.none = true; return; }
    if (this.now !== n || n.src || !this.s.on || n.t >= b.duration) return;
    const ctx = this.s.ctx, src = ctx.createBufferSource(), g = ctx.createGain(); src.buffer = b; g.gain.value = (n.c.gain || 1) * 2; src.connect(g); g.connect(this.s.master);
    if (n.held) src.playbackRate.value = 0; src.start(0, n.t); n.src = src; n.g = g;
  }
  // 매 프레임: on = 달 탐사 중 (웅웅거림), paused = 안내창이 떠 멈춤
  update(on, paused) {
    this.ambience(on && !paused);
    if (paused) { if (this.now && !this.now.held) { this.now.held = true; if (this.now.src) this.now.src.playbackRate.value = 0; } return; }
    const n = this.now;
    if (n) {
      if (n.held) { n.held = false; if (n.src) n.src.playbackRate.value = 1; n.ck = null; }
      if (!n.ready) return;
      if (n.src && !this.s.on) { try { n.src.stop(); } catch (e) { /* 이미 끝남 */ } n.src = null; }
      if (!n.src && !n.none && this.s.on) this.voice(n);
      const live = !!(n.src && this.s.on && this.s.ctx.state === 'running');
      const ct = live ? this.s.ctx.currentTime : performance.now() / 1000; if (n.ck !== live) { n.ck = live; n.ct = ct; } n.t += Math.max(0, ct - n.ct); n.ct = ct;   // 자막은 소리의 실제 재생 시각을 따름
      const L = n.c.lines; let i = -1; for (let k = 0; k < L.length; k++) if (n.t >= L[k][0]) i = k;
      if (i !== n.i) { n.i = i; this.caption(L[i]); }
      if (n.t > n.c.dur + 0.4) { this.now = null; this.last = performance.now(); this.caption(null); }
    } else if (this.queue.length && (this.queue[0].c.now || performance.now() - this.last > 1200)) {
      const q = this.queue.shift(); if (performance.now() - q.at < (q.c.wait || 25) * 1000) this.start(q);
    }
  }
  hush() { if (this.amb) this.amb.g.gain.setTargetAtTime(0, this.s.ctx.currentTime, 0.3); }
  ambience(on) {
    const s = this.s, c = s.ctx; if (!s.ready) return;
    if (!this.amb) {
      if (!on) return;
      const g = c.createGain(), hg = c.createGain(), ng = c.createGain(), f = c.createBiquadFilter(); g.gain.value = 0; hg.gain.value = 0.5; ng.gain.value = 0.10;
      f.type = 'bandpass'; f.frequency.value = 1700; f.Q.value = 0.8; s.loop(s.white).connect(f); f.connect(ng); ng.connect(g);
      for (const [hz, v] of [[58, 0.5], [116, 0.22], [174.6, 0.1]]) { const o = c.createOscillator(), og = c.createGain(); o.frequency.value = hz; og.gain.value = v; o.connect(og); og.connect(hg); o.start(); }
      hg.connect(g); g.connect(s.master); this.amb = { g };
    }
    this.amb.g.gain.setTargetAtTime(on ? (this.now ? 0.05 : 0.11) : 0, c.currentTime, 0.5);
  }
}
