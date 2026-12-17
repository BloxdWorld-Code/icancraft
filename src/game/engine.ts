import {
  Color3,
  Color4,
  DirectionalLight,
  Engine,
  HemisphericLight,
  Mesh,
  MeshBuilder,
  Scene,
  StandardMaterial,
  UniversalCamera,
  Vector3,
} from '@babylonjs/core';
import { BLOCKS, SURVIVAL_RECIPES } from './blocks';
import { SurvivalPlayer } from './player';
import { createTerrainMaterials } from './textures';
import { BlockId, HudSnapshot } from './types';
import { VoxelWorld } from './world';

export class IcanCraftEngine {
  private engine: Engine;
  private scene: Scene;
  private camera: UniversalCamera;
  private world: VoxelWorld;
  private player: SurvivalPlayer;
  private highlightBox: Mesh;
  private sunLight: DirectionalLight;
  private hemiLight: HemisphericLight;

  private isMining = false;
  private miningBlock: [number, number, number] | null = null;
  private miningTimer = 0;

  private dayTime = 0.25; // 0..1 cycle (0.25 = morning)
  private hudTimer = 0;
  public isPaused = true;

  constructor(
    private canvas: HTMLCanvasElement,
    private onHudUpdate: (hud: HudSnapshot) => void,
    private onOpenCrafting: () => void
  ) {
    this.engine = new Engine(canvas, true, { preserveDrawingBuffer: true, stencil: true });
    this.scene = new Scene(this.engine);
    this.scene.fogMode = Scene.FOGMODE_LINEAR;
    this.scene.fogStart = 38;
    this.scene.fogEnd = 62;

    this.hemiLight = new HemisphericLight('hemi', new Vector3(0, 1, 0), this.scene);
    this.hemiLight.intensity = 0.65;

    this.sunLight = new DirectionalLight('sun', new Vector3(-0.4, -1, -0.3), this.scene);
    this.sunLight.intensity = 0.85;

    this.camera = new UniversalCamera('playerCam', new Vector3(8, 35, 8), this.scene);
    this.camera.minZ = 0.1;
    this.camera.fov = 1.1;
    this.camera.angularSensibility = 1800;

    // Wireframe block selector box
    this.highlightBox = MeshBuilder.CreateBox('selector', { size: 1.008 }, this.scene);
    const selMat = new StandardMaterial('selMat', this.scene);
    selMat.diffuseColor = new Color3(0, 0, 0);
    selMat.emissiveColor = new Color3(1, 1, 1);
    selMat.wireframe = true;
    this.highlightBox.material = selMat;
    this.highlightBox.isPickable = false;
    this.highlightBox.setEnabled(false);

    const { opaqueMat, transparentMat } = createTerrainMaterials(this.scene);
    this.world = new VoxelWorld(this.scene, opaqueMat, transparentMat);

    // Pre-generate initial spawn area synchronously
    for (let cx = -2; cx <= 2; cx++) {
      for (let cz = -2; cz <= 2; cz++) {
        this.world.ensureChunk(cx, cz);
      }
    }
    for (let i = 0; i < 10; i++) {
      this.world.updateAround(8, 8, 3);
    }

    const spawnY = this.world.getSurfaceHeight(8, 8) + 1;
    this.player = new SurvivalPlayer(this.camera, this.world, new Vector3(8.5, spawnY, 8.5));

    this.setupMouseControls();
    this.startLoop();
  }

  private setupMouseControls() {
    this.canvas.addEventListener('mousemove', (e) => {
      if (document.pointerLockElement === this.canvas && !this.isPaused && !this.player.isDead) {
        this.camera.rotation.y += e.movementX * 0.0022;
        this.camera.rotation.x += e.movementY * 0.0022;
        const limit = Math.PI / 2 - 0.02;
        this.camera.rotation.x = Math.max(-limit, Math.min(limit, this.camera.rotation.x));
      }
    });

    this.canvas.addEventListener('mousedown', (e) => {
      if (document.pointerLockElement !== this.canvas) return;
      if (this.isPaused || this.player.isDead) return;

      if (e.button === 0) {
        this.isMining = true;
      } else if (e.button === 2) {
        this.handleRightClick();
      }
    });

    window.addEventListener('mouseup', (e) => {
      if (e.button === 0) {
        this.isMining = false;
        this.miningBlock = null;
        this.miningTimer = 0;
      }
    });

    this.canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    window.addEventListener('resize', () => this.engine.resize());
  }

  private getLookRay() {
    const forward = this.camera.getDirection(Vector3.Forward());
    return {
      origin: {
        x: this.camera.position.x,
        y: this.camera.position.y,
        z: this.camera.position.z,
      },
      dir: { x: forward.x, y: forward.y, z: forward.z },
    };
  }

  private handleRightClick() {
    const ray = this.getLookRay();
    const hit = this.world.raycast(ray.origin, ray.dir, 5.5);
    if (!hit) return;

    // Interact with Crafting Table if clicked
    if (hit.blockId === BlockId.CRAFTING_TABLE) {
      document.exitPointerLock();
      this.onOpenCrafting();
      return;
    }

    const activeSlot = this.player.hotbar[this.player.selectedSlot];
    if (!activeSlot || activeSlot.count <= 0) return;

    const [px, py, pz] = hit.placePos;
    if (this.player.intersectsBlock(px, py, pz)) return;

    const existing = this.world.getBlock(px, py, pz);
    if (existing === BlockId.AIR || existing === BlockId.WATER) {
      if (this.world.setBlock(px, py, pz, activeSlot.blockId)) {
        activeSlot.count--;
        if (activeSlot.count <= 0) {
          this.player.hotbar[this.player.selectedSlot] = null;
        }
      }
    }
  }

  public craftRecipe(recipeId: string): boolean {
    const recipe = SURVIVAL_RECIPES.find((r) => r.id === recipeId);
    if (!recipe) return false;

    for (const ing of recipe.ingredients) {
      let have = 0;
      for (const s of this.player.hotbar) {
        if (s && s.blockId === ing.blockId) have += s.count;
      }
      if (have < ing.count) return false;
    }

    for (const ing of recipe.ingredients) {
      this.player.consumeItem(ing.blockId, ing.count);
    }
    this.player.addItem(recipe.output.blockId, recipe.output.count);
    this.emitHud();
    return true;
  }

  public selectSlot(index: number) {
    this.player.selectedSlot = index;
    this.emitHud();
  }

  public respawnPlayer() {
    const spawnY = this.world.getSurfaceHeight(8, 8) + 1;
    this.player.respawn(new Vector3(8.5, spawnY, 8.5));
    this.emitHud();
  }

  private updateDayNight(dt: number) {
    this.dayTime = (this.dayTime + dt / 480) % 1; // 8-minute full day/night cycle
    const angle = this.dayTime * Math.PI * 2;
    const sunHeight = Math.sin(angle);
    const daylight = Math.max(0.14, Math.min(1, sunHeight * 0.8 + 0.45));

    this.hemiLight.intensity = 0.22 + daylight * 0.55;
    this.sunLight.intensity = Math.max(0, sunHeight) * 0.9;
    this.sunLight.direction.set(-Math.cos(angle), -Math.max(0.2, sunHeight), -0.3);

    const skyR = 0.05 + daylight * 0.44;
    const skyG = 0.08 + daylight * 0.66;
    const skyB = 0.16 + daylight * 0.82;
    this.scene.clearColor = new Color4(skyR, skyG, skyB, 1);
    this.scene.fogColor = new Color3(skyR, skyG, skyB);
  }

  private getFormattedTime(): string {
    const totalMinutes = Math.floor(((this.dayTime + 0.25) % 1) * 24 * 60);
    const hrs = Math.floor(totalMinutes / 60);
    const mins = totalMinutes % 60;
    return `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}`;
  }

  private startLoop() {
    this.engine.runRenderLoop(() => {
      const dt = Math.min(0.05, this.engine.getDeltaTime() / 1000);

      this.world.updateAround(this.player.position.x, this.player.position.z, 3);
      this.player.update(dt, this.isPaused);
      this.updateDayNight(dt);

      const ray = this.getLookRay();
      const hit = this.world.raycast(ray.origin, ray.dir, 5.5);

      let breakProgress = 0;

      if (hit && !this.isPaused && !this.player.isDead) {
        const [hx, hy, hz] = hit.hitPos;
        this.highlightBox.setEnabled(true);
        this.highlightBox.position.set(hx + 0.5, hy + 0.5, hz + 0.5);

        if (this.isMining) {
          if (
            !this.miningBlock ||
            this.miningBlock[0] !== hx ||
            this.miningBlock[1] !== hy ||
            this.miningBlock[2] !== hz
          ) {
            this.miningBlock = [hx, hy, hz];
            this.miningTimer = 0;
          }

          const def = BLOCKS[hit.blockId];
          if (def.hardness < Infinity) {
            this.miningTimer += dt;
            breakProgress = Math.min(1, this.miningTimer / def.hardness);

            if (this.miningTimer >= def.hardness) {
              this.world.setBlock(hx, hy, hz, BlockId.AIR);
              if (def.drop !== BlockId.AIR) {
                this.player.addItem(def.drop, 1);
              }
              this.miningBlock = null;
              this.miningTimer = 0;
              breakProgress = 0;
            }
          }
        }
      } else {
        this.highlightBox.setEnabled(false);
        this.miningBlock = null;
        this.miningTimer = 0;
      }

      this.hudTimer += dt;
      if (this.hudTimer >= 0.08) {
        this.hudTimer = 0;
        this.emitHud(hit ? BLOCKS[hit.blockId].name : null, breakProgress);
      }

      this.scene.render();
    });
  }

  private emitHud(targetBlockName: string | null = null, breakProgress = 0) {
    this.onHudUpdate({
      health: this.player.health,
      maxHealth: this.player.maxHealth,
      hunger: this.player.hunger,
      maxHunger: this.player.maxHunger,
      hotbar: this.player.hotbar.map((item) => (item ? { ...item } : null)),
      selectedSlot: this.player.selectedSlot,
      coords: {
        x: Math.floor(this.player.position.x),
        y: Math.floor(this.player.position.y),
        z: Math.floor(this.player.position.z),
      },
      fps: Math.round(this.engine.getFps()),
      timeOfDay: this.getFormattedTime(),
      targetBlockName,
      breakProgress,
      isDead: this.player.isDead,
    });
  }

  public dispose() {
    this.engine.dispose();
  }
}
