import { DynamicTexture, Scene, StandardMaterial, Texture } from '@babylonjs/core';

export const ATLAS_GRID = 16; // 16x16 tiles
export const TILE_SIZE = 32;  // 32x32 realistic procedural pixels per tile

function seededHash(x: number, y: number, seed: number): number {
  const n = Math.sin(x * 127.1 + y * 311.7 + seed * 74.7) * 43758.5453123;
  return n - Math.floor(n);
}

function paintTile(
  ctx: CanvasRenderingContext2D,
  tileIndex: number,
  painter: (x: number, y: number, n1: number, n2: number) => [number, number, number, number]
) {
  const tx = (tileIndex % ATLAS_GRID) * TILE_SIZE;
  const ty = Math.floor(tileIndex / ATLAS_GRID) * TILE_SIZE;
  const img = ctx.createImageData(TILE_SIZE, TILE_SIZE);

  for (let y = 0; y < TILE_SIZE; y++) {
    for (let x = 0; x < TILE_SIZE; x++) {
      const n1 = seededHash(x, y, tileIndex + 1);
      const n2 = seededHash(Math.floor(x / 2), Math.floor(y / 2), tileIndex + 99);
      const [r, g, b, a] = painter(x, y, n1, n2);
      const idx = (y * TILE_SIZE + x) * 4;
      img.data[idx] = Math.max(0, Math.min(255, r));
      img.data[idx + 1] = Math.max(0, Math.min(255, g));
      img.data[idx + 2] = Math.max(0, Math.min(255, b));
      img.data[idx + 3] = Math.max(0, Math.min(255, a));
    }
  }
  ctx.putImageData(img, tx, ty);
}

export function createTerrainMaterials(scene: Scene): {
  opaqueMat: StandardMaterial;
  transparentMat: StandardMaterial;
} {
  const size = ATLAS_GRID * TILE_SIZE;
  const dynTex = new DynamicTexture('terrainAtlas', { width: size, height: size }, scene, false, Texture.NEAREST_SAMPLINGMODE);
  const ctx = dynTex.getContext() as CanvasRenderingContext2D;

  // 0: Grass Top (rich organic blades)
  paintTile(ctx, 0, (x, y, n1, n2) => {
    const v = (n1 - 0.5) * 28 + (n2 - 0.5) * 24;
    return [62 + v * 0.7, 134 + v, 46 + v * 0.6, 255];
  });

  // 1: Grass Side (overhanging turf + soil)
  paintTile(ctx, 1, (x, y, n1, n2) => {
    const edge = 5 + Math.floor(seededHash(x, 0, 11) * 5);
    const v = (n1 - 0.5) * 26 + (n2 - 0.5) * 20;
    if (y < edge) {
      return [62 + v * 0.7, 132 + v, 46 + v * 0.6, 255];
    }
    const pebble = n1 > 0.9 ? 25 : 0;
    return [118 + v + pebble, 83 + v * 0.8 + pebble, 56 + v * 0.7 + pebble, 255];
  });

  // 2: Dirt
  paintTile(ctx, 2, (_x, _y, n1, n2) => {
    const v = (n1 - 0.5) * 28 + (n2 - 0.5) * 22;
    const pebble = n1 > 0.91 ? 28 : 0;
    return [118 + v + pebble, 83 + v * 0.8 + pebble, 56 + v * 0.7 + pebble, 255];
  });

  // 3: Realistic Granite Stone
  paintTile(ctx, 3, (x, y, n1, n2) => {
    const strata = Math.sin(y * 0.45 + n2 * 2.5) * 10;
    const v = (n1 - 0.5) * 24 + (n2 - 0.5) * 22 + strata;
    return [126 + v, 130 + v, 136 + v, 255];
  });

  // 4: Sand
  paintTile(ctx, 4, (x, y, n1, n2) => {
    const ripple = Math.sin((x + y * 0.5) * 0.5) * 6;
    const v = (n1 - 0.5) * 18 + (n2 - 0.5) * 14 + ripple;
    return [222 + v, 208 + v, 152 + v, 255];
  });

  // 5: Water (translucent)
  paintTile(ctx, 5, (x, y, n1, n2) => {
    const wave = Math.sin(x * 0.4 + y * 0.3) * 14;
    const v = (n1 - 0.5) * 16 + wave;
    return [34 + v * 0.5, 118 + v, 224 + v * 0.7, 185];
  });

  // 6: Oak Log Bark
  paintTile(ctx, 6, (x, y, n1, n2) => {
    const ridge = Math.sin(x * 1.1 + n2 * 2) * 18;
    const v = (n1 - 0.5) * 20 + ridge;
    return [96 + v, 70 + v * 0.8, 42 + v * 0.6, 255];
  });

  // 7: Oak Log Rings (Top)
  paintTile(ctx, 7, (x, y, n1) => {
    const dx = x - TILE_SIZE / 2;
    const dy = y - TILE_SIZE / 2;
    const dist = Math.sqrt(dx * dx + dy * dy);
    if (dist > 13.5) return;
    const ring = Math.sin(dist * 1.8) * 15 + (n1 - 0.5) * 12;
    return [176 + ring, 138 + ring * 0.8, 86 + ring * 0.6, 255];
  });

  // 8: Oak Leaves
  paintTile(ctx, 8, (_x, _y, n1, n2) => {
    if (n1 < 0.16) return;
    const v = (n1 - 0.5) * 32 + (n2 - 0.5) * 24;
    return [46 + v * 0.7, 114 + v, 38 + v * 0.6, 255];
  });

  // 9: Oak Planks
  paintTile(ctx, 9, (x, y, n1) => {
    const board = y % 8 === 0 || (x % 16 === 0 && Math.floor(y / 8) % 2 === 0);
    const grain = Math.sin(x * 0.3 + Math.floor(y / 8) * 3) * 8 + (n1 - 0.5) * 16;
    const shade = board ? -32 : grain;
    return [178 + shade, 136 + shade * 0.8, 78 + shade * 0.6, 255];
  });

  // 10: Cobblestone
  paintTile(ctx, 10, (x, y, n1, n2) => {
    const cell = Math.sin(x * 0.75) * Math.cos(y * 0.75);
    const mortar = cell < -0.55 ? -34 : 0;
    const v = (n1 - 0.5) * 24 + (n2 - 0.5) * 20 + mortar;
    return [108 + v, 112 + v, 117 + v, 255];
  });

  // 11: Coal Ore
  paintTile(ctx, 11, (x, y, n1, n2) => {
    const fleck = n2 > 0.76 && x > 3 && x < 29 && y > 3 && y < 29;
    if (fleck) return [28 + n1 * 14, 30 + n1 * 14, 34 + n1 * 14, 255];
    const v = (n1 - 0.5) * 22;
    return [124 + v, 128 + v, 134 + v, 255];
  });

  // 12: Iron Ore
  paintTile(ctx, 12, (x, y, n1, n2) => {
    const fleck = n2 > 0.77 && x > 3 && x < 29 && y > 3 && y < 29;
    if (fleck) return [208 + n1 * 24, 168 + n1 * 20, 132 + n1 * 18, 255];
    const v = (n1 - 0.5) * 22;
    return [124 + v, 128 + v, 134 + v, 255];
  });

  // 13: Crafting Table Top
  paintTile(ctx, 13, (x, y, n1) => {
    const border = x < 3 || x > 28 || y < 3 || y > 28;
    const grid = (x === 11 || x === 20 || y === 11 || y === 20) && !border;
    const v = (n1 - 0.5) * 16;
    if (grid) return [55 + v, 38 + v, 22 + v, 255];
    if (border) return [110 + v, 76 + v, 42 + v, 255];
    return [168 + v, 126 + v, 74 + v, 255];
  });

  // 14: Crafting Table Side
  paintTile(ctx, 14, (x, y, n1) => {
    const v = (n1 - 0.5) * 16;
    if (y < 6) return [105 + v, 72 + v, 40 + v, 255];
    if (x > 10 && x < 21 && y > 10 && y < 24) return [80 + v, 86 + v, 94 + v, 255];
    return [164 + v, 122 + v, 70 + v, 255];
  });

  // 15: Bedrock
  paintTile(ctx, 15, (_x, _y, n1, n2) => {
    const v = (n1 - 0.5) * 45 + (n2 - 0.5) * 40;
    return [44 + v, 44 + v, 48 + v, 255];
  });

  // 16: Snow
  paintTile(ctx, 16, (_x, _y, n1, n2) => {
    const v = (n1 - 0.5) * 12 + (n2 - 0.5) * 10;
    return [240 + v, 246 + v, 252 + v, 255];
  });

  // 17: Fired Bricks
  paintTile(ctx, 17, (x, y, n1) => {
    const row = Math.floor(y / 8);
    const mortarY = y % 8 === 0;
    const mortarX = (x + (row % 2) * 8) % 16 === 0;
    if (mortarY || mortarX) return;
    const v = (n1 - 0.5) * 24;
    return [156 + v, 62 + v * 0.6, 48 + v * 0.5, 255];
  });

  dynTex.update(false);
  dynTex.hasAlpha = true;

  const opaqueMat = new StandardMaterial('terrainOpaqueMat', scene);
  opaqueMat.diffuseTexture = dynTex;
  opaqueMat.specularColor.set(0.06, 0.06, 0.06);
  opaqueMat.ambientColor.set(0.55, 0.55, 0.55);

  const transparentMat = new StandardMaterial('terrainTransparentMat', scene);
  transparentMat.diffuseTexture = dynTex;
  transparentMat.useAlphaFromDiffuseTexture = true;
  transparentMat.transparencyMode = StandardMaterial.MATERIAL_ALPHABLEND;
  transparentMat.backFaceCulling = false;
  transparentMat.specularColor.set(0.25, 0.25, 0.35);

  return { opaqueMat, transparentMat };
}
