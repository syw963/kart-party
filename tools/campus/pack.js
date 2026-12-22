// 삼각형 묶음 → 칸마다 나눠 짧은 숫자로. 한 칸 = { cat, 자리 가운데 c, 반지름 s, 꼭짓점 nv, 색인 ni, 시작 o }
'use strict';
class Pack { constructor() { this.chunks = []; this.buf = []; this.off = 0; }
  raw(a) { const o = this.off, b = Buffer.from(a.buffer, a.byteOffset, a.byteLength); this.buf.push(b); this.off += b.length; const pad = (4 - this.off % 4) % 4; if (pad) { this.buf.push(Buffer.alloc(pad)); this.off += pad; } return o; }
  // q: { P, N(3), C(3, 선형), A(알파), U(2, 0~64로 맞춘 것), X(4: 층, 거칠기, 금속, 종류), W(법선 w) } 꼭짓점마다
  add(cat, q, meta = {}) { const n = q.P.length / 3; if (!n) return; const bb = [1e9, 1e9, 1e9, -1e9, -1e9, -1e9]; for (let i = 0; i < n * 3; i++) { const a = i % 3; bb[a] = Math.min(bb[a], q.P[i]); bb[a + 3] = Math.max(bb[a + 3], q.P[i]); }
    const c = [0, 1, 2].map((a) => (bb[a] + bb[a + 3]) / 2), s = Math.max(...[0, 1, 2].map((a) => (bb[a + 3] - bb[a]) / 2), 1) * 1.0001, map = new Map(), idx = [], pos = [], nrm = [], col = [], uv = [], aux = [], i16 = (v) => Math.max(-32767, Math.min(32767, Math.round(v * 32767))), u8 = (v) => Math.max(0, Math.min(255, Math.round(v * 255))), i8 = (v) => Math.max(-127, Math.min(127, Math.round(v * 127))), u16 = (v) => Math.max(0, Math.min(65535, Math.round(v * 65535)));
    let ref = 0; for (let i = 0; i < n; i++) { const p = [i16((q.P[i * 3] - c[0]) / s), i16((q.P[i * 3 + 1] - c[1]) / s), i16((q.P[i * 3 + 2] - c[2]) / s)], no = [i8(q.N[i * 3]), i8(q.N[i * 3 + 1]), i8(q.N[i * 3 + 2]), i8(q.W ? q.W[i] : 0)], co = [u8(Math.sqrt(Math.max(0, q.C[i * 3]))), u8(Math.sqrt(Math.max(0, q.C[i * 3 + 1]))), u8(Math.sqrt(Math.max(0, q.C[i * 3 + 2]))), u8(q.A ? q.A[i] : 1)], u = [u16(q.U[i * 2]), u16(q.U[i * 2 + 1])], x = [q.X[i * 4], q.X[i * 4 + 1], q.X[i * 4 + 2], q.X[i * 4 + 3]];
      const key = p.join() + '|' + no.join() + '|' + co.join() + '|' + u.join() + '|' + x.join(); let k = map.get(key); if (k === undefined) { k = ref++; map.set(key, k); pos.push(...p, 0); nrm.push(...no); col.push(...co); uv.push(...u); aux.push(...x); } idx.push(k); }
    // 넓이 없는 조각은 버림
    const I = []; for (let t = 0; t < idx.length; t += 3) if (idx[t] !== idx[t + 1] && idx[t + 1] !== idx[t + 2] && idx[t] !== idx[t + 2]) I.push(idx[t], idx[t + 1], idx[t + 2]); if (!I.length) return;
    const big = ref > 65535, o = this.raw(new Int16Array(pos)); this.raw(new Int8Array(nrm)); this.raw(new Uint8Array(col)); this.raw(new Uint16Array(uv)); this.raw(new Uint8Array(aux)); this.raw(big ? new Uint32Array(I) : new Uint16Array(I));
    this.chunks.push({ cat, c: c.map((v) => +v.toFixed(3)), s: +s.toFixed(4), h: [0, 1, 2].map((a) => +((bb[a + 3] - bb[a]) / 2).toFixed(2)), nv: ref, ni: I.length, big: big ? 1 : 0, o, ...meta }); }
  get data() { return Buffer.concat(this.buf); } }
// 꼭짓점 묶음 모으개
const bag = () => ({ P: [], N: [], C: [], A: [], U: [], X: [], W: [] });
module.exports = { Pack, bag };
