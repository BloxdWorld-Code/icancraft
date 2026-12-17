import { UniversalCamera, Vector3 } from '@babylonjs/core';
import { BLOCKS } from './blocks';
import { BlockId, InventoryItem } from './types';
import { VoxelWorld } from './world';

const PLAYER_WIDTH = 0.6;
const PLAYER_HEIGHT = 1.75;
const EYE_HEIGHT = 1.6;
const GRAVITY = -26;
const JUMP_SPEED = 8.6;
const WALK_SPEED = 5.2;
const SPRINT_SPEED = 7.8;

export class SurvivalPlayer {
  public position: Vector3;
  public velocity = new Vector3(0, 0, 0);
  public onGround = false;

  public health = 20;
  public maxHealth = 20;
  public hunger = 20;
  public maxHunger = 20;
  public isDead = false;

  public hotbar: (InventoryItem | null)[] = Array(9).fill(null);
  public selectedSlot = 0;

  private keys = new Set<string>();
  private fallStartY: number | null = null;
  private hungerTimer = 0;
  private regenTimer = 0;

  constructor(private camera: UniversalCamera, private world: VoxelWorld, spawnPos: Vector3) {
    this.position = spawnPos.clone();
    this.giveStarterKit();
    this.bindInput();
  }

  private giveStarterKit() {
    this.hotbar[0] = { blockId: BlockId.OAK_PLANKS, count: 16 };
    this.hotbar[1] = { blockId: BlockId.COBBLESTONE, count: 16 };
    this.hotbar[2] = { blockId: BlockId.CRAFTING_TABLE, count: 1 };
  }

  public respawn(spawnPos: Vector3) {
    this.position.copyFrom(spawnPos);
    this.velocity.set(0, 0, 0);
    this.health = 20;
    this.hunger = 20;
    this.isDead = false;
    this.fallStartY = null;
  }

  private bindInput() {
    window.addEventListener('keydown', (e) => {
      this.keys.add(e.code);
      if (e.code.startsWith('Digit')) {
        const num = parseInt(e.code.replace('Digit', ''), 10);
        if (num >= 1 && num <= 9) {
          this.selectedSlot = num - 1;
        }
      }
    });

    window.addEventListener('keyup', (e) => {
      this.keys.delete(e.code);
    });

    window.addEventListener('wheel', (e) => {
      if (document.pointerLockElement) {
        const dir = e.deltaY > 0 ? 1 : -1;
        this.selectedSlot = (this.selectedSlot + dir + 9) % 9;
      }
    });
  }

  public addItem(blockId: BlockId, count = 1): boolean {
    if (blockId === BlockId.AIR) return false;
    for (let i = 0; i < 9; i++) {
      const item = this.hotbar[i];
      if (item && item.blockId === blockId && item.count < 64) {
        const add = Math.min(64 - item.count, count);
        item.count += add;
        count -= add;
        if (count <= 0) return true;
      }
    }
    for (let i = 0; i < 9; i++) {
      if (!this.hotbar[i]) {
        this.hotbar[i] = { blockId, count: Math.min(64, count) };
        return true;
      }
    }
    return false;
  }

  public consumeItem(blockId: BlockId, count = 1): boolean {
    let total = 0;
    for (const slot of this.hotbar) {
      if (slot && slot.blockId === blockId) total += slot.count;
    }
    if (total < count) return false;

    let remaining = count;
    for (let i = 0; i < 9; i++) {
      const slot = this.hotbar[i];
      if (slot && slot.blockId === blockId) {
        const take = Math.min(slot.count, remaining);
        slot.count -= take;
        remaining -= take;
        if (slot.count <= 0) this.hotbar[i] = null;
        if (remaining <= 0) break;
      }
    }
    return true;
  }
  public intersectsBlock(bx: number, by: number, bz: number): boolean {
    const hw = PLAYER_WIDTH / 2;
    return (
      this.position.x + hw > bx &&
      this.position.x - hw < bx + 1 &&
      this.position.y + PLAYER_HEIGHT > by &&
      this.position.y < by + 1 &&
      this.position.z + hw > bz &&
      this.position.z - hw < bz + 1
    );
  }

  private collidesAt(pos: Vector3): boolean {
    const hw = PLAYER_WIDTH / 2 - 0.01;
    const minX = Math.floor(pos.x - hw);
    const maxX = Math.floor(pos.x + hw);
    const minY = Math.floor(pos.y);
    const maxY = Math.floor(pos.y + PLAYER_HEIGHT - 0.01);
    const minZ = Math.floor(pos.z - hw);
    const maxZ = Math.floor(pos.z + hw);

    for (let x = minX; x <= maxX; x++) {
      for (let y = minY; y <= maxY; y++) {
        for (let z = minZ; z <= maxZ; z++) {
          const b = this.world.getBlock(x, y, z);
          if (BLOCKS[b].solid) return true;
        }
      }
    }
    return false;
  }

  public update(dt: number, paused: boolean) {
    if (this.isDead || paused) {
      this.camera.position.set(this.position.x, this.position.y + EYE_HEIGHT, this.position.z);
      return;
    }

    const inWater = this.world.getBlock(
      Math.floor(this.position.x),
      Math.floor(this.position.y + 0.5),
      Math.floor(this.position.z)
    ) === BlockId.WATER;

    const forward = new Vector3(Math.sin(this.camera.rotation.y), 0, Math.cos(this.camera.rotation.y));
    const right = new Vector3(Math.cos(this.camera.rotation.y), 0, -Math.sin(this.camera.rotation.y));

    let moveX = 0;
    let moveZ = 0;

    if (this.keys.has('KeyW')) { moveX += forward.x; moveZ += forward.z; }
    if (this.keys.has('KeyS')) { moveX -= forward.x; moveZ -= forward.z; }
    if (this.keys.has('KeyD')) { moveX += right.x; moveZ += right.z; }
    if (this.keys.has('KeyA')) { moveX -= right.x; moveZ -= right.z; }

    const len = Math.hypot(moveX, moveZ);
    const sprinting = this.keys.has('ShiftLeft') && this.hunger > 4 && len > 0;
    const speed = inWater ? 3.2 : sprinting ? SPRINT_SPEED : WALK_SPEED;

    if (len > 0) {
      this.velocity.x = (moveX / len) * speed;
      this.velocity.z = (moveZ / len) * speed;
    } else {
      this.velocity.x = 0;
      this.velocity.z = 0;
    }

    if (inWater) {
      this.velocity.y = this.keys.has('Space') ? 4.2 : -1.8;
      this.fallStartY = null;
    } else {
      if (this.keys.has('Space') && this.onGround) {
        this.velocity.y = JUMP_SPEED;
        this.onGround = false;
      }
      this.velocity.y += GRAVITY * dt;
    }

    const nextX = this.position.clone();
    nextX.x += this.velocity.x * dt;
    if (!this.collidesAt(nextX)) this.position.x = nextX.x;

    const nextZ = this.position.clone();
    nextZ.z += this.velocity.z * dt;
    if (!this.collidesAt(nextZ)) this.position.z = nextZ.z;

    const nextY = this.position.clone();
    nextY.y += this.velocity.y * dt;
    if (!this.collidesAt(nextY)) {
      if (!this.onGround && this.velocity.y < 0 && this.fallStartY === null) {
        this.fallStartY = this.position.y;
      }
      this.position.y = nextY.y;
      this.onGround = false;
    } else {
      if (this.velocity.y < 0) {
        if (this.fallStartY !== null) {
          const fallDist = this.fallStartY - this.position.y;
          if (fallDist > 3.6) {
            const dmg = Math.floor(fallDist - 3);
            this.takeDamage(dmg);
          }
          this.fallStartY = null;
        }
        this.onGround = true;
      }
      this.velocity.y = 0;
    }

    this.hungerTimer += dt * (sprinting ? 2.5 : 1);
    if (this.hungerTimer > 28) {
      this.hungerTimer = 0;
      if (this.hunger > 0) this.hunger--;
      else this.takeDamage(1);
    }

    if (this.hunger >= 16 && this.health < this.maxHealth) {
      this.regenTimer += dt;
      if (this.regenTimer >= 4) {
        this.regenTimer = 0;
        this.health = Math.min(this.maxHealth, this.health + 1);
      }
    }

    this.camera.position.set(this.position.x, this.position.y + EYE_HEIGHT, this.position.z);
  }

  public takeDamage(amount: number) {
    if (this.isDead) return;
    this.health = Math.max(0, this.health - amount);
    if (this.health === 0) {
      this.isDead = true;
      if (document.pointerLockElement) {
        document.exitPointerLock();
      }
    }
  }
}
