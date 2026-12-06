import * as THREE from 'three';

/**
 * High-resolution procedural PBR Canvas textures (100% offline, zero external assets).
 * Optimized for high-DPI OLED mobile screens like iQOO 15.
 */

export function createConveyorBeltTextures(): {
  map: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
} {
  const size = 512;
  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = size;
  colorCanvas.height = size;
  const ctx = colorCanvas.getContext('2d')!;

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = size;
  bumpCanvas.height = size;
  const bCtx = bumpCanvas.getContext('2d')!;

  // Dark vulcanized rubber base
  ctx.fillStyle = '#1b1f26';
  ctx.fillRect(0, 0, size, size);

  bCtx.fillStyle = '#404040';
  bCtx.fillRect(0, 0, size, size);

  // Subtle rubber grain noise
  for (let i = 0; i < 4000; i++) {
    const x = Math.random() * size;
    const y = Math.random() * size;
    const v = 22 + Math.floor(Math.random() * 18);
    ctx.fillStyle = `rgb(${v},${v + 2},${v + 6})`;
    ctx.fillRect(x, y, 2, 2);
  }

  // Chevron grip ribs
  const step = 64;
  ctx.strokeStyle = '#2d3440';
  ctx.lineWidth = 10;
  ctx.lineCap = 'round';

  bCtx.strokeStyle = '#e5e5e5';
  bCtx.lineWidth = 10;
  bCtx.lineCap = 'round';

  for (let y = -step; y < size + step; y += step) {
    ctx.beginPath();
    ctx.moveTo(28, y + 26);
    ctx.lineTo(size / 2, y);
    ctx.lineTo(size - 28, y + 26);
    ctx.stroke();

    bCtx.beginPath();
    bCtx.moveTo(28, y + 26);
    bCtx.lineTo(size / 2, y);
    bCtx.lineTo(size - 28, y + 26);
    bCtx.stroke();
  }

  // Side guide track lines
  ctx.fillStyle = '#11151b';
  ctx.fillRect(0, 0, 18, size);
  ctx.fillRect(size - 18, 0, 18, size);

  const map = new THREE.CanvasTexture(colorCanvas);
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(1, 5);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;

  const bumpMap = new THREE.CanvasTexture(bumpCanvas);
  bumpMap.wrapS = THREE.RepeatWrapping;
  bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.repeat.set(1, 5);
  bumpMap.anisotropy = 8;

  return { map, bumpMap };
}

export function createFactoryFloorTexture(): THREE.CanvasTexture {
  const size = 1024;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  // Industrial slate epoxy concrete
  ctx.fillStyle = '#1a202c';
  ctx.fillRect(0, 0, size, size);

  // Subtle concrete variation patches
  for (let i = 0; i < 6500; i++) {
    const x = Math.random() * size;
    const y = Math.random() * size;
    const r = 1 + Math.random() * 3;
    const shade = 24 + Math.floor(Math.random() * 20);
    ctx.fillStyle = `rgba(${shade}, ${shade + 5}, ${shade + 12}, 0.35)`;
    ctx.fillRect(x, y, r, r);
  }

  // Tile expansion joints
  ctx.strokeStyle = 'rgba(8, 12, 18, 0.75)';
  ctx.lineWidth = 3;
  const grid = 256;
  for (let p = 0; p <= size; p += grid) {
    ctx.beginPath();
    ctx.moveTo(p, 0);
    ctx.lineTo(p, size);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(0, p);
    ctx.lineTo(size, p);
    ctx.stroke();
  }

  // Fine inner technical grid
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.06)';
  ctx.lineWidth = 1;
  for (let p = 0; p <= size; p += 64) {
    ctx.beginPath();
    ctx.moveTo(p, 0);
    ctx.lineTo(p, size);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, p);
    ctx.lineTo(size, p);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(6, 6);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

export function createCardboardTexture(isReject: boolean): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  if (isReject) {
    // High-visibility industrial reject / oversized crate
    ctx.fillStyle = '#8b2635';
    ctx.fillRect(0, 0, size, size);

    // Subtle metallic ribs
    ctx.fillStyle = 'rgba(255,255,255,0.06)';
    for (let y = 0; y < size; y += 32) {
      ctx.fillRect(0, y, size, 12);
    }

    // Yellow-black warning stripe band
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, size - 90, size, 52);
    ctx.clip();
    ctx.fillStyle = '#eab308';
    ctx.fillRect(0, size - 90, size, 52);
    ctx.fillStyle = '#111827';
    for (let x = -100; x < size + 100; x += 44) {
      ctx.beginPath();
      ctx.moveTo(x, size - 90);
      ctx.lineTo(x + 22, size - 90);
      ctx.lineTo(x - 10, size - 38);
      ctx.lineTo(x - 32, size - 38);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();

    // Label
    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(36, 42, 220, 96);
    ctx.fillStyle = '#991b1b';
    ctx.font = 'bold 34px monospace';
    ctx.fillText('OVERSIZE', 54, 88);
    ctx.fillStyle = '#1e293b';
    ctx.font = 'bold 20px monospace';
    ctx.fillText('REJECT // H>MAX', 54, 120);
  } else {
    // Realistic kraft corrugated cardboard
    ctx.fillStyle = '#b98957';
    ctx.fillRect(0, 0, size, size);

    // Kraft fiber noise
    for (let i = 0; i < 4500; i++) {
      const x = Math.random() * size;
      const y = Math.random() * size;
      ctx.fillStyle = Math.random() > 0.5 ? 'rgba(92,60,30,0.12)' : 'rgba(245,220,185,0.1)';
      ctx.fillRect(x, y, 4, 2);
    }

    // Packing tape across center
    ctx.fillStyle = 'rgba(218, 178, 120, 0.72)';
    ctx.fillRect(0, size / 2 - 26, size, 52);
    ctx.strokeStyle = 'rgba(120, 82, 42, 0.35)';
    ctx.lineWidth = 2;
    ctx.strokeRect(0, size / 2 - 26, size, 52);

    // Shipping barcode sticker
    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(42, 44, 196, 118);
    ctx.fillStyle = '#0f172a';
    ctx.font = 'bold 20px monospace';
    ctx.fillText('S7-LOGISTICS', 56, 74);
    for (let x = 58; x < 220; x += 6) {
      const w = Math.random() > 0.45 ? 3 : 1.5;
      ctx.fillRect(x, 88, w, 52);
    }
    ctx.font = '14px monospace';
    ctx.fillText('ID: 1214-DC-OK', 56, 154);
  }

  // Dark border edges for crispness
  ctx.strokeStyle = 'rgba(0,0,0,0.22)';
  ctx.lineWidth = 10;
  ctx.strokeRect(0, 0, size, size);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

export function createHazardStripeTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#f59e0b';
  ctx.fillRect(0, 0, size, size);

  ctx.fillStyle = '#111827';
  for (let i = -size; i < size * 2; i += 48) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i + 24, 0);
    ctx.lineTo(i + 24 - size, size);
    ctx.lineTo(i - size, size);
    ctx.closePath();
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 1);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}
