import { build } from 'vite';
import fs from 'fs';
import path from 'path';

async function buildExtension() {
  console.log('[FrameFill] Starting extension build...');

  const distDir = path.resolve('dist');
  if (fs.existsSync(distDir)) {
    fs.rmSync(distDir, { recursive: true, force: true });
  }
  fs.mkdirSync(distDir, { recursive: true });

  // 1. Build HTML Entry points (Popup and Options)
  console.log('[FrameFill] Building Popup and Options HTML...');
  await build({
    configFile: false,
    root: path.resolve('src'),
    base: '',
    build: {
      outDir: distDir,
      emptyOutDir: false,
      target: 'es2022',
      minify: true,
      sourcemap: false,
      reportCompressedSize: false,
      rollupOptions: {
        input: {
          popup: path.resolve('src/popup/popup.html'),
          options: path.resolve('src/options/options.html')
        },
        output: {
          entryFileNames: 'assets/[name].js',
          chunkFileNames: 'assets/[name].js',
          assetFileNames: 'assets/[name].[ext]'
        }
      }
    }
  });

  // 2. Build Content Script as standalone bundle (no external chunk splitting)
  console.log('[FrameFill] Building Content script...');
  await build({
    configFile: false,
    build: {
      outDir: distDir,
      emptyOutDir: false,
      target: 'es2022',
      minify: true,
      sourcemap: false,
      reportCompressedSize: false,
      lib: {
        entry: path.resolve('src/content/content.ts'),
        name: 'FrameFillContent',
        formats: ['iife'],
        fileName: () => 'content.js'
      },
      rollupOptions: {
        output: {
          extend: true
        }
      }
    }
  });

  // 3. Build Background Service Worker
  console.log('[FrameFill] Building Service Worker...');
  await build({
    configFile: false,
    build: {
      outDir: distDir,
      emptyOutDir: false,
      target: 'es2022',
      minify: true,
      sourcemap: false,
      reportCompressedSize: false,
      lib: {
        entry: path.resolve('src/background/service-worker.ts'),
        name: 'FrameFillWorker',
        formats: ['es'],
        fileName: () => 'service-worker.js'
      }
    }
  });

  // 4. Copy CSS and Icons
  console.log('[FrameFill] Copying Content styles and icons...');
  fs.copyFileSync(path.resolve('src/content/styles.css'), path.join(distDir, 'content.css'));

  const iconsDist = path.join(distDir, 'icons');
  fs.mkdirSync(iconsDist, { recursive: true });
  const iconFiles = ['icon16.png', 'icon32.png', 'icon48.png', 'icon128.png', 'icon.svg'];
  for (const file of iconFiles) {
    const srcPath = path.resolve('icons', file);
    if (fs.existsSync(srcPath)) {
      fs.copyFileSync(srcPath, path.join(iconsDist, file));
    }
  }

  // 5. Generate distribution manifest.json
  console.log('[FrameFill] Writing production manifest.json...');
  const pkg = JSON.parse(fs.readFileSync(path.resolve('package.json'), 'utf-8'));
  const manifest = {
    manifest_version: 3,
    minimum_chrome_version: "104", // object-view-box (bar trimming) + Navigation API
    content_security_policy: {
      extension_pages: "script-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'"
    },
    homepage_url: "https://github.com/thelokeshsain/framefill-chrome-extension",
    name: "FRAMEFILL",
    version: pkg.version,
    description: "Fill the frame. Keep the content. Intelligently scales video to fill 16:10 laptop screens without cropping.",
    icons: {
      "16": "icons/icon16.png",
      "32": "icons/icon32.png",
      "48": "icons/icon48.png",
      "128": "icons/icon128.png"
    },
    action: {
      "default_title": "FRAMEFILL",
      "default_popup": "popup/popup.html",
      "default_icon": {
        "16": "icons/icon16.png",
        "32": "icons/icon32.png",
        "48": "icons/icon48.png"
      }
    },
    options_ui: {
      "page": "options/options.html",
      "open_in_tab": true
    },
    background: {
      "service_worker": "service-worker.js",
      "type": "module"
    },
    content_scripts: [
      {
        "matches": ["http://*/*", "https://*/*"],
        "js": ["content.js"],
        "css": ["content.css"],
        "run_at": "document_idle",
        "all_frames": true
      }
    ],
    permissions: [
      "storage"
    ],
    commands: {
      "toggle-framefill": {
        "suggested_key": {
          "default": "Alt+Shift+F"
        },
        "description": "Toggle FrameFill scaling mode"
      }
    }
  };

  fs.writeFileSync(path.join(distDir, 'manifest.json'), JSON.stringify(manifest, null, 2));

  // Also write manifest.json to root for direct testing
  fs.writeFileSync(path.resolve('manifest.json'), JSON.stringify(manifest, null, 2));

  console.log('[FrameFill] Extension build completed successfully in ./dist');
}

buildExtension().catch((err) => {
  console.error('[FrameFill] Build failed:', err);
  process.exit(1);
});
