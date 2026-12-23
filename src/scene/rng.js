/** RNG có hạt giống (mulberry32): bố cục cảnh giống hệt nhau mỗi lần dựng lại / đổi chất lượng. */
export function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
/** Tiện ích quanh một rng: số thực trong [a,b), số nguyên [a,b] */
export function rngKit(rng) {
  return {
    rng,
    r: (a = 0, b = 1) => a + rng() * (b - a),
    i: (a, b) => a + Math.floor(rng() * (b - a + 1)),
    pick: (arr) => arr[Math.floor(rng() * arr.length)],
  };
}
