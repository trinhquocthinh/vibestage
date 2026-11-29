import { spawn } from 'node:child_process';
import { mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { chromium } from 'playwright';

const ROOT = resolve(import.meta.dirname, '..');
const POSTERS_DIR = resolve(ROOT, 'showcase/public/posters');
const EXPORTS_DIR = resolve(ROOT, 'showcase/public/exports');

mkdirSync(POSTERS_DIR, { recursive: true });
mkdirSync(EXPORTS_DIR, { recursive: true });

const PROTOTYPES = [
  { id: 'tilt-card', path: '/tilt-card/index.html', exportFile: 'tilt-card-4x5.png', posterFile: 'tilt-card.webp' },
  { id: 'glitch-type', path: '/glitch-type/index.html', exportFile: 'glitch-type-4x5.png', posterFile: 'glitch-type.webp' },
  { id: 'polaroid', path: '/polaroid/index.html', exportFile: 'polaroid-4x5.png', posterFile: 'polaroid.webp' },
];

function startViteServer(configFile, port) {
  return new Promise((resolveReady, rejectReady) => {
    const child = spawn(
      'npx',
      ['vite', '--config', configFile, '--host', '127.0.0.1', '--port', String(port), '--strictPort'],
      {
        cwd: ROOT,
        stdio: ['ignore', 'pipe', 'pipe'],
      },
    );
    let output = '';
    const timer = setTimeout(() => rejectReady(new Error(`Vite timeout: ${output}`)), 20000);
    child.stdout.on('data', (chunk) => {
      output += chunk.toString();
      if (output.includes(`:${port}`)) {
        clearTimeout(timer);
        resolveReady(child);
      }
    });
    child.stderr.on('data', (chunk) => {
      output += chunk.toString();
    });
  });
}

function readPngDimensions(filePath) {
  const buf = readFileSync(filePath);
  if (buf.subarray(0, 8).toString('hex') !== '89504e470d0a1a0a') {
    throw new Error(`Invalid PNG header for ${filePath}`);
  }
  return {
    width: buf.readUInt32BE(16),
    height: buf.readUInt32BE(20),
  };
}

async function run() {
  const protoServer = await startViteServer('vite.prototypes.config.ts', 4174);
  const browser = await chromium.launch({
    headless: true,
    args: ['--enable-webgl', '--ignore-gpu-blocklist'],
  });

  try {
    for (const item of PROTOTYPES) {
      const page = await browser.newPage({ viewport: { width: 1280, height: 840 } });
      const errors = [];
      page.on('pageerror', (err) => errors.push(err.message));
      page.on('console', (msg) => {
        if (msg.type() === 'error') errors.push(msg.text());
      });

      await page.goto(`http://127.0.0.1:4174${item.path}`, { waitUntil: 'networkidle' });
      await page.waitForSelector('#stage-canvas canvas');
      await page.waitForTimeout(450);

      // Tải ảnh 4:5 (1080×1350) qua nút Export thật
      const [download] = await Promise.all([
        page.waitForEvent('download'),
        page.click('#export-btn'),
      ]);
      const exportTarget = resolve(EXPORTS_DIR, item.exportFile);
      await download.saveAs(exportTarget);
      const exportStat = statSync(exportTarget);
      const pngDims = readPngDimensions(exportTarget);
      if (pngDims.width !== 1080 || pngDims.height !== 1350) {
        throw new Error(`Expected 1080x1350 for ${item.id}, got ${pngDims.width}x${pngDims.height}`);
      }

      // Tạo ScenePoster .webp chuẩn 960×720 từ canvas đang chạy và kiểm tra pixel không rỗng
      const posterResult = await page.evaluate(() => {
        const src = document.querySelector('#stage-canvas canvas');
        if (!(src instanceof HTMLCanvasElement)) return null;
        const off = document.createElement('canvas');
        off.width = 960;
        off.height = 720;
        const ctx = off.getContext('2d');
        if (!ctx) return null;
        ctx.fillStyle = '#09090B';
        ctx.fillRect(0, 0, 960, 720);
        const scale = Math.min(960 / src.width, 720 / src.height);
        const drawW = src.width * scale;
        const drawH = src.height * scale;
        ctx.drawImage(src, (960 - drawW) / 2, (720 - drawH) / 2, drawW, drawH);

        const centerData = ctx.getImageData(280, 160, 400, 400).data;
        let maxLuma = 0;
        for (let i = 0; i < centerData.length; i += 16) {
          const luma = centerData[i] + centerData[i + 1] + centerData[i + 2];
          if (luma > maxLuma) maxLuma = luma;
        }
        return { dataUrl: off.toDataURL('image/webp', 0.9), maxLuma };
      });

      if (!posterResult || !posterResult.dataUrl.startsWith('data:image/webp;base64,')) {
        throw new Error(`Failed to render WebP poster for ${item.id}`);
      }
      if (posterResult.maxLuma < 120) {
        throw new Error(`Center pixels appear blank for ${item.id} (maxLuma=${posterResult.maxLuma})`);
      }
      const webpBuffer = Buffer.from(posterResult.dataUrl.split(',')[1], 'base64');
      writeFileSync(resolve(POSTERS_DIR, item.posterFile), webpBuffer);

      if (errors.length > 0) {
        throw new Error(`Console/page errors on ${item.id}: ${errors.join('; ')}`);
      }
      console.log(
        `✅ ${item.id}: export=${pngDims.width}x${pngDims.height} (${exportStat.size}B), poster=${webpBuffer.length}B, maxLuma=${posterResult.maxLuma}`,
      );
      await page.close();
    }

    // Kiểm tra chạy trên điện thoại tầm trung (360×800) & User-Agent in-app browser X/Zalo
    for (const ua of [
      {
        name: 'X-InApp-iOS',
        ua: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) Twitter for iPhone',
        width: 390,
        height: 844,
      },
      {
        name: 'Zalo-Android',
        ua: 'Mozilla/5.0 (Linux; Android 13; SM-A536E) AppleWebKit/537.36 Zalo/24.0',
        width: 360,
        height: 800,
      },
    ]) {
      const context = await browser.newContext({
        viewport: { width: ua.width, height: ua.height },
        userAgent: ua.ua,
        hasTouch: true,
      });
      const page = await context.newPage();
      const errors = [];
      page.on('pageerror', (err) => errors.push(err.message));
      await page.goto('http://127.0.0.1:4174/polaroid/index.html', { waitUntil: 'networkidle' });
      await page.waitForSelector('#stage-canvas canvas');
      await page.touchscreen.tap(180, 260);
      await page.waitForTimeout(250);
      if (errors.length > 0) {
        throw new Error(`Mobile error (${ua.name}): ${errors.join('; ')}`);
      }
      console.log(`✅ Mobile WebView (${ua.name} ${ua.width}x${ua.height}): 0 errors`);
      await context.close();
    }
  } finally {
    await browser.close();
    protoServer.kill('SIGTERM');
  }
}

run().catch((err) => {
  console.error('❌ Verify prototypes failed:', err);
  process.exit(1);
});
