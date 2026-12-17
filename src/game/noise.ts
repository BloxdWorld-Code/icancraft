import { createNoise2D, createNoise3D } from 'simplex-noise';

function mulberry32(seed: number) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export class TerrainNoise {
  private noise2D: (x: number, y: number) => number;
  private detail2D: (x: number, y: number) => number;
  private biome2D: (x: number, y: number) => number;
  private cave3D: (x: number, y: number, z: number) => number;

  constructor(seed = 42069) {
    const rng = mulberry32(seed);
    this.noise2D = createNoise2D(rng);
    this.detail2D = createNoise2D(rng);
    this.biome2D = createNoise2D(rng);
    this.cave3D = createNoise3D(rng);
  }

  public getHeight(wx: number, wz: number): { height: number; moisture: number } {
    const continental = this.noise2D(wx * 0.008, wz * 0.008);
    const hills = this.detail2D(wx * 0.025, wz * 0.025) * 0.35;
    const ridge = Math.abs(this.noise2D(wx * 0.015 + 100, wz * 0.015 + 100));
    const moisture = this.biome2D(wx * 0.006 - 50, wz * 0.006 - 50);

    const combined = continental * 0.65 + hills + (ridge > 0.55 ? (ridge - 0.55) * 1.6 : 0);
    const height = Math.floor(22 + combined * 16);
    return { height: Math.max(4, Math.min(54, height)), moisture };
  }

  public isCave(wx: number, wy: number, wz: number): boolean {
    if (wy <= 2 || wy > 32) return false;
    const val = this.cave3D(wx * 0.055, wy * 0.075, wz * 0.055);
    return val > 0.64;
  }

  public getOre(wx: number, wy: number, wz: number): 'coal' | 'iron' | null {
    const c = this.cave3D(wx * 0.14 + 200, wy * 0.14, wz * 0.14);
    if (c > 0.72 && wy < 36) return 'coal';
    const ir = this.cave3D(wx * 0.16 - 200, wy * 0.16, wz * 0.16);
    if (ir > 0.76 && wy < 24) return 'iron';
    return null;
  }
}
