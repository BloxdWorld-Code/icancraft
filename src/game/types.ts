export enum BlockId {
  AIR = 0,
  GRASS = 1,
  DIRT = 2,
  STONE = 3,
  SAND = 4,
  WATER = 5,
  OAK_LOG = 6,
  OAK_LEAVES = 7,
  OAK_PLANKS = 8,
  COBBLESTONE = 9,
  COAL_ORE = 10,
  IRON_ORE = 11,
  CRAFTING_TABLE = 12,
  BEDROCK = 13,
  SNOW = 14,
  BRICK = 15,
}

export interface BlockDef {
  id: BlockId;
  name: string;
  solid: boolean;
  transparent: boolean;
  hardness: number; // seconds to break by hand
  drop: BlockId;
  textures: {
    top: number;
    bottom: number;
    side: number;
  };
  swatchColor: string;
}

export interface InventoryItem {
  blockId: BlockId;
  count: number;
}

export interface Recipe {
  id: string;
  name: string;
  output: InventoryItem;
  ingredients: InventoryItem[];
}

export interface HudSnapshot {
  health: number;
  maxHealth: number;
  hunger: number;
  maxHunger: number;
  hotbar: (InventoryItem | null)[];
  selectedSlot: number;
  coords: { x: number; y: number; z: number };
  fps: number;
  timeOfDay: string;
  targetBlockName: string | null;
  breakProgress: number;
  isDead: boolean;
}
