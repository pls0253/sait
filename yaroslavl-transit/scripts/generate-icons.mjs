/* ============================================================
   Generate PWA Icons — Run with: node scripts/generate-icons.mjs
   ============================================================ */

import { createCanvas } from 'canvas';
import { writeFileSync, mkdirSync, existsSync } from 'fs';
import { join } from 'path';

const sizes = [72, 96, 128, 144, 152, 192, 384, 512];
const outDir = join(process.cwd(), 'public', 'icons');

if (!existsSync(outDir)) mkdirSync(outDir, { recursive: true });

function drawIcon(size) {
  const canvas = createCanvas(size, size);
  const ctx = canvas.getContext('2d');

  // Background gradient
  const grad = ctx.createLinearGradient(0, 0, size, size);
  grad.addColorStop(0, '#0d5c75');
  grad.addColorStop(1, '#0a4a5e');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  // Rounded rect clip
  const radius = size * 0.2;
  ctx.beginPath();
  ctx.roundRect(0, 0, size, size, radius);
  ctx.clip();

  // Letter "Я"
  ctx.fillStyle = '#fff';
  ctx.font = `700 ${size * 0.5}px system-ui, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('Я', size / 2, size * 0.45);

  // Three dots
  ctx.fillStyle = '#ff9a85';
  const dotSize = size * 0.045;
  [0.32, 0.5, 0.68].forEach(k => {
    ctx.beginPath();
    ctx.arc(size * k, size * 0.76, dotSize, 0, Math.PI * 2);
    ctx.fill();
  });

  return canvas.toBuffer('image/png');
}

sizes.forEach(size => {
  const png = drawIcon(size);
  writeFileSync(join(outDir, `icon-${size}.png`), png);
  console.log(`✓ icon-${size}.png`);
});

console.log('\nDone! Icons generated in public/icons/');