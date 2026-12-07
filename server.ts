import {registerPlanTranscription} from './server/planTranscription.ts';
import {registerProrunAI} from './server/prorunAI.ts';
import {registerStravaIntegration} from './server/stravaIntegration.ts';

import express from "express";
import { createServer as createViteServer } from "vite";
import path from "path";
import fs from 'fs';
import { fileURLToPath } from "url";
import cors from "cors";
import dotenv from "dotenv";

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

async function startServer() {
  const app = express();
  const PORT = process.env.NODE_ENV === 'production' ? Number(process.env.PORT) || 3000 : 3000;

  app.use(cors());
  registerPlanTranscription(app);
  app.use(express.json({ limit: '512kb' }));

  registerProrunAI(app);
  registerStravaIntegration(app);

  // Health check
  app.get("/api/health", (_req, res) => {
    res.json({ status: "ok", database: "supabase" });
  });

  // Vite middleware for development
  let viteInstance: Awaited<ReturnType<typeof createViteServer>> | null = null;

  if (process.env.NODE_ENV !== "production") {
    console.log("[Server] Mode: Development (using Vite middleware)");
    const vitePromise = createViteServer({
      server: { middlewareMode: true, hmr: false },
      appType: "spa",
    });

    vitePromise
      .then((vite) => {
        viteInstance = vite;
      })
      .catch((err) => {
        console.error("[Server] Vite initialization error:", err);
      });

    app.use(async (req, res, next) => {
      try {
        const vite = viteInstance || (await vitePromise);
        vite.middlewares(req, res, next);
      } catch (err) {
        next(err);
      }
    });
  } else {
    // Serve static files in production
    const rootPath = process.cwd();
    const distPath = path.join(rootPath, "dist");
    
    console.log(`[Server] Mode: Production. Serving from: ${distPath}`);
    
    // In production, everything from public should be in dist/
    app.use(express.static(distPath, { 
      redirect: false,
      setHeaders: (res, filePath) => {
        res.setHeader('Access-Control-Allow-Origin', '*');
        if (filePath.endsWith('.mjs') || filePath.endsWith('.js')) {
          res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
        } else if (filePath.endsWith('.png')) {
          res.setHeader('Content-Type', 'image/png');
          res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
        }
      }
    }));

    // Fallback: if for any reason an asset wasn't copied to `dist`, also
    // serve static files directly from the `public` folder in the repo root.
    // This helps prevent 404s for critical icons (manifest/app icons) when
    // the build pipeline didn't include them.
    const publicPath = path.join(rootPath, 'public');
    if (fs.existsSync(publicPath)) {
      console.log(`[Server] Also serving static assets from: ${publicPath}`);
      app.use(express.static(publicPath, {
        redirect: false,
        setHeaders: (res, filePath) => {
          res.setHeader('Access-Control-Allow-Origin', '*');
          if (filePath.endsWith('.mjs') || filePath.endsWith('.js')) {
            res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
          } else if (filePath.endsWith('.png')) {
            res.setHeader('Content-Type', 'image/png');
            res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
          }
        }
      }));
    }
    
    app.get("*", (req, res) => {
      const isFile = req.path.includes('.');
      if (isFile && !req.path.endsWith('.html')) {
        console.warn(`[Production] 404 static file: ${req.path}`);
        return res.status(404).send('Not found');
      }
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  const httpServer = app.listen(PORT, "0.0.0.0", () => {
    console.log(`Server running on http://localhost:${PORT}`);
  });

  const shutdown = async () => {
    try {
      if (viteInstance) {
        await viteInstance.close();
      }
    } catch {
      // Ignore close errors during shutdown
    }
    httpServer.close(() => process.exit(0));
  };

  process.once("SIGTERM", shutdown);
  process.once("SIGINT", shutdown);
}

startServer();
