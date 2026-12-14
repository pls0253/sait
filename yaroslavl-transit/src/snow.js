/* ============================================================
   Snow Animation — Canvas-based falling snow
   ============================================================ */

let animationId = null;
let canvas = null;
let ctx = null;
let flakes = [];
let width = 0;
let height = 0;
let dpr = 1;

export function initSnow(canvasEl) {
  canvas = canvasEl;
  ctx = canvas.getContext('2d');
  dpr = window.devicePixelRatio || 1;

  resize();
  createFlakes();
  animate();

  window.addEventListener('resize', resize);
}

function resize() {
  width = window.innerWidth;
  height = window.innerHeight;
  canvas.width = width * dpr;
  canvas.height = height * dpr;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}

function createFlakes() {
  const count = width < 700 ? 60 : 120;
  flakes = [];
  for (let i = 0; i < count; i++) {
    flakes.push({
      x: Math.random() * width,
      y: Math.random() * height,
      r: 1 + Math.random() * 2.5,
      v: 0.4 + Math.random() * 1.0,
      sway: Math.random() * 0.6 + 0.2,
      phase: Math.random() * Math.PI * 2,
      opacity: 0.4 + Math.random() * 0.5
    });
  }
}

function animate() {
  ctx.clearRect(0, 0, width, height);

  ctx.fillStyle = 'rgba(255, 255, 255, 0.9)';
  ctx.shadowColor = 'rgba(40, 70, 95, 0.4)';
  ctx.shadowBlur = 3;

  for (const f of flakes) {
    f.y += f.v;
    f.phase += 0.01;
    f.x += Math.sin(f.phase) * f.sway;

    if (f.y > height + 5) {
      f.y = -5;
      f.x = Math.random() * width;
    }

    ctx.globalAlpha = f.opacity;
    ctx.beginPath();
    ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.globalAlpha = 1;
  ctx.shadowBlur = 0;

  animationId = requestAnimationFrame(animate);
}

export function stopSnow() {
  if (animationId) {
    cancelAnimationFrame(animationId);
    animationId = null;
  }
  window.removeEventListener('resize', resize);
}