<template>
  <canvas ref="canvasRef" class="pet-canvas-renderer" />
</template>

<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, watch } from 'vue';
import manifest from './outfits_manifest.json';
import { PetAnimationFSM, type OutfitId } from './PetAnimationFSM';

const props = withDefaults(
  defineProps<{
    outfitId?: OutfitId;
    scale?: number;
    width?: number;
    height?: number;
  }>(),
  {
    outfitId: 'sport',
    scale: 1,
    width: 320,
    height: 320,
  }
);

const canvasRef = ref<HTMLCanvasElement | null>(null);
const fsm = new PetAnimationFSM(props.outfitId);
const outfitImages = new Map<OutfitId, HTMLImageElement>();
const readyOutfits = new Set<OutfitId>();

let rafId: number | null = null;
let lastTime = 0;

const OUTFIT_IDS: OutfitId[] = ['sport', 'training', 'review', 'rest'];

/**
 * 提前预加载 4 张 spritesheet_all.png，确保切换装扮时零闪烁
 */
async function preloadAllOutfits(): Promise<void> {
  const tasks = OUTFIT_IDS.map((id) => {
    const entry = manifest.outfits[id];
    return new Promise<void>((resolve) => {
      const img = new Image();
      img.decoding = 'async';
      img.onload = () => {
        outfitImages.set(id, img);
        readyOutfits.add(id);
        resolve();
      };
      img.onerror = () => {
        console.warn(`[PetCanvasRenderer] Failed to load outfit: ${id} (${entry.spritesheet})`);
        resolve();
      };
      img.src = entry.spritesheet;
    });
  });
  await Promise.all(tasks);
}

function renderFrame(now: number): void {
  const canvas = canvasRef.value;
  const ctx = canvas?.getContext('2d');
  if (!canvas || !ctx) {
    rafId = requestAnimationFrame(renderFrame);
    return;
  }

  const deltaMs = lastTime ? Math.min(now - lastTime, 100) : 16.67;
  lastTime = now;

  fsm.update(deltaMs);
  const snap = fsm.getSnapshot();
  const cfg = fsm.getCurrentConfig();
  const entry = manifest.outfits[snap.outfitId];

  // 仅替换绘制纹理源，不重置动作进度、坐标和状态机
  const activeImg = readyOutfits.has(snap.outfitId)
    ? outfitImages.get(snap.outfitId)
    : outfitImages.get(manifest.defaultOutfitId as OutfitId);

  ctx.clearRect(0, 0, canvas.width, canvas.height);

  if (activeImg) {
    const fw = entry.frameWidth;
    const fh = entry.frameHeight;
    const sx = snap.frameIndex * fw;
    const sy = cfg.row * fh;

    // 保持脚底锚点 anchor: { x: 0.5, y: 1.0 } 与等比缩放
    const drawW = fw * snap.scale;
    const drawH = fh * snap.scale;
    const dx = snap.x - drawW * snap.anchor.x;
    const dy = snap.y - drawH * snap.anchor.y;

    ctx.drawImage(activeImg, sx, sy, fw, fh, dx, dy, drawW, drawH);
  }

  rafId = requestAnimationFrame(renderFrame);
}

watch(
  () => props.outfitId,
  (nextOutfit) => {
    fsm.setOutfit(nextOutfit);
  }
);

watch(
  () => props.scale,
  (nextScale) => {
    fsm.setScale(nextScale);
  }
);

onMounted(async () => {
  const canvas = canvasRef.value;
  if (canvas) {
    canvas.width = props.width;
    canvas.height = props.height;
    // 默认将脚底锚点放在画布底部居中
    fsm.setPosition(canvas.width / 2, canvas.height - 16);
    fsm.setScale(props.scale);
  }

  await preloadAllOutfits();
  rafId = requestAnimationFrame(renderFrame);
});

onBeforeUnmount(() => {
  if (rafId !== null) {
    cancelAnimationFrame(rafId);
    rafId = null;
  }
});

defineExpose({
  fsm,
  preloadAllOutfits,
});
</script>

<style scoped>
.pet-canvas-renderer {
  display: block;
  image-rendering: auto;
}
</style>
