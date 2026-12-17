import { Mesh, Scene, StandardMaterial, VertexData } from '@babylonjs/core';
import { BLOCKS } from './blocks';
import { TerrainNoise } from './noise';
import { ATLAS_GRID } from './textures';
import { BlockId } from './types';

export const CHUNK_SIZE = 16;
export const CHUNK_HEIGHT = 64;
export const SEA_LEVEL = 18;

interface FaceSpec {
  dir: [number, number, number];
  corners: [number, number, number][];
  uvFace: 'top' | 'bottom' | 'side';
  shade: number;
}

const FACES: FaceSpec[] = [
  // +Y Top
  {
    dir:,
    corners: [[0, 1, 1], [1, 1, 1], [1, 1, 0], [0, 1, 0]],
    uvFace: 'top',
    shade: 1.0,
  },
  // -Y Bottom
  {
    dir: [0, -1, 0],
    corners: [[0, 0, 0], [1, 0, 0], [1, 0, 1], [0, 0, 1]],
    uvFace: 'bottom',
    shade: 0.55,
  },
  // +X East
  {
    dir:,
    corners: [[1, 0, 0], [1, 1, 0], [1, 1, 1], [1, 0, 1]],
    uvFace: 'side',
    shade: 0.82,
  },
  // -X West
  {
    dir: [-1, 0, 0],
    corners: [[0, 0, 1], [0, 1, 1], [0, 1, 0], [0, 0, 0]],
    uvFace: 'side',
    shade: 0.82,
  },
  // +Z North
  {
    dir:,
    corners: [[1, 0, 1], [1, 1, 1], [0, 1, 1], [0, 0, 1]],
    uvFace: 'side',
    shade: 0.9,
  },
  // -Z South
  {
    dir: [0, 0, -1],
    corners: [[0, 0, 0], [0, 1, 0], [1, 1, 0], [1, 0, 0]],
    uvFace: 'side',
    shade: 0.72,
  },
];

export class VoxelWorld {
  private chunks = new Map<string, Uint8Array>();
  private meshes = new Map<string, { opaque: Mesh; water: Mesh }>();
  private dirtyChunks = new Set<string>();
  private noise = new TerrainNoise(1337);

  constructor(
    private scene: Scene,
    private opaqueMat: StandardMaterial,
    private transparentMat: StandardMaterial
  ) {}

  private key(cx: number, cz: number): string {
    return `${cx},${cz}`;
  }

  private index(lx: number, y: number, lz: number): number {
    return y * CHUNK_SIZE * CHUNK_SIZE + lz * CHUNK_SIZE + lx;
  }

  public ensureChunk(cx: number, cz: number): Uint8Array {
    const k = this.key(cx, cz);
    const existing = this.chunks.get(k);
    if (existing) return existing;

    const data = new Uint8Array(CHUNK_SIZE * CHUNK_HEIGHT * CHUNK_SIZE);
    this.chunks.set(k, data);

    const baseX = cx * CHUNK_SIZE;
    const baseZ = cz * CHUNK_SIZE;

    for (let lx = 0; lx < CHUNK_SIZE; lx++) {
      for (let lz = 0; lz < CHUNK_SIZE; lz++) {
        const wx = baseX + lx;
        const wz = baseZ + lz;
        const { height, moisture } = this.noise.getHeight(wx, wz);

        for (let y = 0; y < CHUNK_HEIGHT; y++) {
          let block = BlockId.AIR;

          if (y === 0) {
            block = BlockId.BEDROCK;
          } else if (y <= height) {
            if (this.noise.isCave(wx, y, wz) && y < height - 2) {
              block = BlockId.AIR;
            } else if (y === height) {
              if (height <= SEA_LEVEL + 1) {
                block = BlockId.SAND;
              } else if (height >= 35) {
                block = BlockId.SNOW;
              } else if (moisture < -0.42) {
                block = BlockId.SAND;
              } else {
                block = BlockId.GRASS;
              }
            } else if (y >= height - 3) {
              block = height <= SEA_LEVEL + 1 || moisture < -0.42 ? BlockId.SAND : BlockId.DIRT;
            } else {
              const ore = this.noise.getOre(wx, y, wz);
              if (ore === 'coal') block = BlockId.COAL_ORE;
              else if (ore === 'iron') block = BlockId.IRON_ORE;
              else block = BlockId.STONE;
            }
          } else if (y <= SEA_LEVEL) {
            block = BlockId.WATER;
          }

          data[this.index(lx, y, lz)] = block;
        }

        if (
          lx >= 2 &&
          lx <= CHUNK_SIZE - 3 &&
          lz >= 2 &&
          lz <= CHUNK_SIZE - 3 &&
          height > SEA_LEVEL + 2 &&
          height < 33 &&
          moisture >= -0.2
        ) {
          const treeHash = Math.abs(Math.sin(wx * 12.9898 + wz * 78.233) * 43758.5453) % 1;
          if (treeHash < 0.018 && data[this.index(lx, height, lz)] === BlockId.GRASS) {
            this.placeTreeInChunk(data, lx, height + 1, lz);
          }
        }
      }
    }

    this.dirtyChunks.add(k);
    return data;
  }

  private placeTreeInChunk(data: Uint8Array, lx: number, baseY: number, lz: number) {
    const trunkHeight = 5;
    if (baseY + trunkHeight + 2 >= CHUNK_HEIGHT) return;

    for (let dy = 0; dy < trunkHeight; dy++) {
      data[this.index(lx, baseY + dy, lz)] = BlockId.OAK_LOG;
    }

    for (let dy = trunkHeight - 2; dy <= trunkHeight + 1; dy++) {
      const radius = dy >= trunkHeight ? 1 : 2;
      for (let dx = -radius; dx <= radius; dx++) {
        for (let dz = -radius; dz <= radius; dz++) {
          if (Math.abs(dx) === radius && Math.abs(dz) === radius && dy === trunkHeight + 1) continue;
          const tx = lx + dx;
          const tz = lz + dz;
          const ty = baseY + dy;
          if (tx >= 0 && tx < CHUNK_SIZE && tz >= 0 && tz < CHUNK_SIZE && ty < CHUNK_HEIGHT) {
            if (data[this.index(tx, ty, tz)] === BlockId.AIR) {
              data[this.index(tx, ty, tz)] = BlockId.OAK_LEAVES;
            }
          }
        }
      }
    }
  }
  public getBlock(wx: number, wy: number, wz: number): BlockId {
    if (wy < 0 || wy >= CHUNK_HEIGHT) return BlockId.AIR;
    const cx = Math.floor(wx / CHUNK_SIZE);
    const cz = Math.floor(wz / CHUNK_SIZE);
    const chunk = this.chunks.get(this.key(cx, cz));
    if (!chunk) return BlockId.AIR;

    const lx = ((wx % CHUNK_SIZE) + CHUNK_SIZE) % CHUNK_SIZE;
    const lz = ((wz % CHUNK_SIZE) + CHUNK_SIZE) % CHUNK_SIZE;
    return chunk[this.index(lx, Math.floor(wy), lz)] as BlockId;
  }

  public setBlock(wx: number, wy: number, wz: number, blockId: BlockId): boolean {
    const fy = Math.floor(wy);
    if (fy <= 0 || fy >= CHUNK_HEIGHT) return false;

    const fx = Math.floor(wx);
    const fz = Math.floor(wz);
    const cx = Math.floor(fx / CHUNK_SIZE);
    const cz = Math.floor(fz / CHUNK_SIZE);
    const chunk = this.ensureChunk(cx, cz);

    const lx = ((fx % CHUNK_SIZE) + CHUNK_SIZE) % CHUNK_SIZE;
    const lz = ((fz % CHUNK_SIZE) + CHUNK_SIZE) % CHUNK_SIZE;
    chunk[this.index(lx, fy, lz)] = blockId;

    this.dirtyChunks.add(this.key(cx, cz));
    if (lx === 0) this.dirtyChunks.add(this.key(cx - 1, cz));
    if (lx === CHUNK_SIZE - 1) this.dirtyChunks.add(this.key(cx + 1, cz));
    if (lz === 0) this.dirtyChunks.add(this.key(cx, cz - 1));
    if (lz === CHUNK_SIZE - 1) this.dirtyChunks.add(this.key(cx, cz + 1));

    return true;
  }

  public updateAround(playerX: number, playerZ: number, renderDistance = 4) {
    const pcx = Math.floor(playerX / CHUNK_SIZE);
    const pcz = Math.floor(playerZ / CHUNK_SIZE);

    for (let dx = -renderDistance; dx <= renderDistance; dx++) {
      for (let dz = -renderDistance; dz <= renderDistance; dz++) {
        if (dx * dx + dz * dz <= renderDistance * renderDistance + 1) {
          this.ensureChunk(pcx + dx, pcz + dz);
        }
      }
    }

    let built = 0;
    for (const k of Array.from(this.dirtyChunks)) {
      const [cx, cz] = k.split(',').map(Number);
      this.rebuildChunkMesh(cx, cz);
      this.dirtyChunks.delete(k);
      built++;
      if (built >= 3) break;
    }
  }

  private rebuildChunkMesh(cx: number, cz: number) {
    const k = this.key(cx, cz);
    const chunk = this.ensureChunk(cx, cz);

    const oPos: number[] = [];
    const oNorm: number[] = [];
    const oUv: number[] = [];
    const oCol: number[] = [];
    const oIdx: number[] = [];

    const wPos: number[] = [];
    const wNorm: number[] = [];
    const wUv: number[] = [];
    const wCol: number[] = [];
    const wIdx: number[] = [];

    const baseX = cx * CHUNK_SIZE;
    const baseZ = cz * CHUNK_SIZE;
    const tileStep = 1 / ATLAS_GRID;
    const pad = 0.0015;

    for (let y = 0; y < CHUNK_HEIGHT; y++) {
      for (let lz = 0; lz < CHUNK_SIZE; lz++) {
        for (let lx = 0; lx < CHUNK_SIZE; lx++) {
          const blockId = chunk[this.index(lx, y, lz)] as BlockId;
          if (blockId === BlockId.AIR) continue;

          const def = BLOCKS[blockId];
          const wx = baseX + lx;
          const wz = baseZ + lz;
          const isWater = blockId === BlockId.WATER;

          for (const face of FACES) {
            const nx = wx + face.dir[0];
            const ny = y + face.dir[1];
            const nz = wz + face.dir[2];

            const neighborId = this.getBlock(nx, ny, nz);
            const neighborDef = BLOCKS[neighborId];

            if (isWater) {
              if (neighborId === BlockId.WATER || (!neighborDef.transparent && neighborId !== BlockId.AIR)) {
                continue;
              }
            } else {
              if (neighborId !== BlockId.AIR && !neighborDef.transparent) {
                continue;
              }
              if (blockId === BlockId.OAK_LEAVES && neighborId === BlockId.OAK_LEAVES) {
                continue;
              }
            }

            const posArr = isWater ? wPos : oPos;
            const normArr = isWater ? wNorm : oNorm;
            const uvArr = isWater ? wUv : oUv;
            const colArr = isWater ? wCol : oCol;
            const idxArr = isWater ? wIdx : oIdx;

            const vStart = posArr.length / 3;
            const tileIdx = def.textures[face.uvFace];
            const tx = tileIdx % ATLAS_GRID;
            const ty = Math.floor(tileIdx / ATLAS_GRID);

            const u0 = tx * tileStep + pad;
            const u1 = (tx + 1) * tileStep - pad;
            const vTop = 1 - ty * tileStep - pad;
            const vBot = 1 - (ty + 1) * tileStep + pad;

            const faceUVs: [number, number][] = [
              [u0, vBot],
              [u0, vTop],
              [u1, vTop],
              [u1, vBot],
            ];

            for (let i = 0; i < 4; i++) {
              const c = face.corners[i];
              const yOffset = isWater && c[1] === 1 && this.getBlock(wx, y + 1, wz) !== BlockId.WATER ? -0.12 : 0;
              posArr.push(wx + c[0], y + c[1] + yOffset, wz + c[2]);
              normArr.push(face.dir[0], face.dir[1], face.dir[2]);
              uvArr.push(faceUVs[i][0], faceUVs[i][1]);
              colArr.push(face.shade, face.shade, face.shade, 1);
            }

            idxArr.push(vStart, vStart + 1, vStart + 2, vStart, vStart + 2, vStart + 3);
          }
        }
      }
    }

    const prev = this.meshes.get(k);
    if (prev) {
      prev.opaque.dispose();
      prev.water.dispose();
    }

    const opaqueMesh = new Mesh(`chunk_opaque_${k}`, this.scene);
    const oVd = new VertexData();
    oVd.positions = oPos;
    oVd.normals = oNorm;
    oVd.uvs = oUv;
    oVd.colors = oCol;
    oVd.indices = oIdx;
    oVd.applyToMesh(opaqueMesh);
    opaqueMesh.material = this.opaqueMat;
    opaqueMesh.isPickable = false;

    const waterMesh = new Mesh(`chunk_water_${k}`, this.scene);
    const wVd = new VertexData();
    wVd.positions = wPos;
    wVd.normals = wNorm;
    wVd.uvs = wUv;
    wVd.colors = wCol;
    wVd.indices = wIdx;
    wVd.applyToMesh(waterMesh);
    waterMesh.material = this.transparentMat;
    waterMesh.isPickable = false;

    this.meshes.set(k, { opaque: opaqueMesh, water: waterMesh });
  }

  public getSurfaceHeight(wx: number, wz: number): number {
    this.ensureChunk(Math.floor(wx / CHUNK_SIZE), Math.floor(wz / CHUNK_SIZE));
    for (let y = CHUNK_HEIGHT - 1; y >= 0; y--) {
      const b = this.getBlock(wx, y, wz);
      if (BLOCKS[b].solid) return y + 1;
    }
    return 30;
  }

  public raycast(
    origin: { x: number; y: number; z: number },
    dir: { x: number; y: number; z: number },
    maxDist = 6
  ): {
    hitPos: [number, number, number];
    placePos: [number, number, number];
    blockId: BlockId;
  } | null {
    const step = 0.05;
    let prevX = Math.floor(origin.x);
    let prevY = Math.floor(origin.y);
    let prevZ = Math.floor(origin.z);

    for (let d = 0; d <= maxDist; d += step) {
      const x = Math.floor(origin.x + dir.x * d);
      const y = Math.floor(origin.y + dir.y * d);
      const z = Math.floor(origin.z + dir.z * d);

      const b = this.getBlock(x, y, z);
      if (b !== BlockId.AIR && b !== BlockId.WATER) {
        return {
          hitPos: [x, y, z],
          placePos: [prevX, prevY, prevZ],
          blockId: b,
        };
      }
      prevX = x;
      prevY = y;
      prevZ = z;
    }
    return null;
  }
}
