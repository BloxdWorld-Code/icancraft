import React, { useEffect, useRef, useState } from 'react';
import { Hammer, Heart, Play, RotateCcw, Utensils, X } from 'lucide-react';
import { BLOCKS, SURVIVAL_RECIPES } from './game/blocks';
import { IcanCraftEngine } from './game/engine';
import { BlockId, HudSnapshot } from './game/types';

const INITIAL_HUD: HudSnapshot = {
  health: 20,
  maxHealth: 20,
  hunger: 20,
  maxHunger: 20,
  hotbar: Array(9).fill(null),
  selectedSlot: 0,
  coords: { x: 8, y: 25, z: 8 },
  fps: 60,
  timeOfDay: '06:00',
  targetBlockName: null,
  breakProgress: 0,
  isDead: false,
};

export default function App() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const engineRef = useRef<IcanCraftEngine | null>(null);

  const [hud, setHud] = useState<HudSnapshot>(INITIAL_HUD);
  const [locked, setLocked] = useState(false);
  const [craftingOpen, setCraftingOpen] = useState(false);

  useEffect(() => {
    if (!canvasRef.current) return;

    const game = new IcanCraftEngine(
      canvasRef.current,
      (snapshot) => setHud(snapshot),
      () => setCraftingOpen(true)
    );
    engineRef.current = game;

    const onLockChange = () => {
      const isLocked = document.pointerLockElement === canvasRef.current;
      setLocked(isLocked);
      if (engineRef.current) {
        engineRef.current.isPaused = !isLocked;
      }
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'KeyE') {
        setCraftingOpen((prev) => {
          const next = !prev;
          if (next && document.pointerLockElement) {
            document.exitPointerLock();
          } else if (!next && canvasRef.current) {
            canvasRef.current.requestPointerLock();
          }
          return next;
        });
      }
    };

    document.addEventListener('pointerlockchange', onLockChange);
    window.addEventListener('keydown', onKeyDown);

    return () => {
      document.removeEventListener('pointerlockchange', onLockChange);
      window.removeEventListener('keydown', onKeyDown);
      game.dispose();
    };
  }, []);

  const resumeGame = () => {
    setCraftingOpen(false);
    canvasRef.current?.requestPointerLock();
  };

  const handleRespawn = () => {
    engineRef.current?.respawnPlayer();
    resumeGame();
  };

  const countInHotbar = (blockId: BlockId) =>
    hud.hotbar.reduce((sum, s) => (s && s.blockId === blockId ? sum + s.count : sum), 0);

  return (
    <>
      <canvas ref={canvasRef} />

      <div className="hud-overlay">
        {/* Top-left telemetry */}
        <div className="top-info">
          <div>
            <strong>IcanCraft</strong> — Survival ({hud.fps} FPS)
          </div>
          <div>
            XYZ: {hud.coords.x} / {hud.coords.y} / {hud.coords.z} &bull; Time: {hud.timeOfDay}
          </div>
          {hud.targetBlockName && <div>Target: {hud.targetBlockName}</div>}
        </div>

        {/* Center Crosshair & Mining Progress */}
        {locked && !hud.isDead && <div className="crosshair" />}
        {locked && hud.breakProgress > 0 && (
          <div className="break-bar-wrap">
            <div className="break-bar-fill" style={{ width: `${hud.breakProgress * 100}%` }} />
          </div>
        )}

        {/* Bottom Health, Hunger & Hotbar */}
        <div className="bottom-hud">
          <div className="bars-row">
            <div className="stat-group" title="Health">
              {Array.from({ length: 10 }).map((_, i) => {
                const filled = hud.health >= (i + 1) * 2;
                const half = !filled && hud.health === i * 2 + 1;
                return (
                  <Heart
                    key={i}
                    size={15}
                    fill={filled ? '#ef4444' : half ? '#f87171' : 'transparent'}
                    color={filled || half ? '#ef4444' : '#475569'}
                  />
                );
              })}
            </div>

            <div className="stat-group" title="Hunger">
              {Array.from({ length: 10 }).map((_, i) => {
                const filled = hud.hunger >= (i + 1) * 2;
                return (
                  <Utensils
                    key={i}
                    size={15}
                    color={filled ? '#f59e0b' : '#475569'}
                  />
                );
              })}
            </div>
          </div>

          <div className="hotbar">
            {hud.hotbar.map((item, idx) => {
              const def = item ? BLOCKS[item.blockId] : null;
              return (
                <div
                  key={idx}
                  className={`slot ${hud.selectedSlot === idx ? 'active' : ''}`}
                  onClick={() => engineRef.current?.selectSlot(idx)}
                >
                  <span className="slot-key">{idx + 1}</span>
                  {def && item && (
                    <>
                      <div
                        className="slot-icon"
                        style={{ backgroundColor: def.swatchColor }}
                        title={def.name}
                      />
                      <span className="slot-count">{item.count}</span>
                    </>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Crafting Modal (E or Right-Click Crafting Table) */}
      {craftingOpen && !hud.isDead && (
        <div className="modal-backdrop">
          <div className="panel">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
              <h2 style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 20 }}>
                <Hammer size={20} /> Survival Crafting
              </h2>
              <button className="btn btn-secondary" onClick={resumeGame}>
                <X size={16} />
              </button>
            </div>

            {SURVIVAL_RECIPES.map((recipe) => {
              const canCraft = recipe.ingredients.every(
                (ing) => countInHotbar(ing.blockId) >= ing.count
              );
              return (
                <div key={recipe.id} className="craft-row">
                  <div>
                    <div style={{ fontWeight: 700 }}>{recipe.name}</div>
                    <div style={{ fontSize: 12, color: '#94a3b8' }}>
                      Requires:{' '}
                      {recipe.ingredients
                        .map((i) => `${i.count}x ${BLOCKS[i.blockId].name}`)
                        .join(', ')}
                    </div>
                  </div>
                  <button
                    className="btn btn-secondary"
                    disabled={!canCraft}
                    style={{ opacity: canCraft ? 1 : 0.45, cursor: canCraft ? 'pointer' : 'not-allowed' }}
                    onClick={() => engineRef.current?.craftRecipe(recipe.id)}
                  >
                    Craft
                  </button>
                </div>
              );
            })}

            <div style={{ marginTop: 16, textAlign: 'right' }}>
              <button className="btn" onClick={resumeGame}>
                Back to Game
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Pause / Start Menu */}
      {!locked && !craftingOpen && !hud.isDead && (
        <div className="modal-backdrop">
          <div className="panel" style={{ textAlign: 'center' }}>
            <h1 style={{ fontSize: 32, marginBottom: 8, letterSpacing: 1 }}>IcanCraft</h1>
            <p style={{ color: '#94a3b8', marginBottom: 20, fontSize: 14 }}>
              Single-Player Voxel Survival Engine
            </p>

            <div
              style={{
                background: '#0f172a',
                padding: 14,
                borderRadius: 8,
                textAlign: 'left',
                fontSize: 13,
                lineHeight: 1.7,
                marginBottom: 22,
                border: '1px solid #334155',
              }}
            >
              <div><strong>WASD</strong> — Move &nbsp;|&nbsp; <strong>Shift</strong> — Sprint &nbsp;|&nbsp; <strong>Space</strong> — Jump / Swim</div>
              <div><strong>Left Click (Hold)</strong> — Mine Block &nbsp;|&nbsp; <strong>Right Click</strong> — Place / Use Block</div>
              <div><strong>1–9 / Scroll</strong> — Select Slot &nbsp;|&nbsp; <strong>E</strong> — Open Crafting Menu</div>
            </div>

            <button className="btn" onClick={resumeGame} style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
              <Play size={18} /> Play Survival
            </button>
          </div>
        </div>
      )}

      {/* Death Screen */}
      {hud.isDead && (
        <div className="modal-backdrop">
          <div className="panel" style={{ textAlign: 'center', borderColor: '#ef4444' }}>
            <h2 style={{ fontSize: 28, color: '#ef4444', marginBottom: 8 }}>You Died!</h2>
            <p style={{ color: '#cbd5e1', marginBottom: 20 }}>
              Survival is unforgiving. Watch your fall height and hunger bar.
            </p>
            <button className="btn" onClick={handleRespawn} style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
              <RotateCcw size={18} /> Respawn
            </button>
          </div>
        </div>
      )}
    </>
  );
}
