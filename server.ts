import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { GEMINI_MODEL } from './server/config.ts';
import { ensureLabInitialized } from './server/lab/incidentLab.ts';
import { ensureKbIndexed, seedInitialTickets } from './server/rag/ingest.ts';
import { apiRouter } from './server/routes/api.ts';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT || 3000);
const isProd = process.env.NODE_ENV === 'production';

async function bootstrap() {
  // 1. Index knowledge base & SRE runbooks, seed tickets, and initialize Incident Lab
  const kbResult = ensureKbIndexed(false);
  const ticketResult = seedInitialTickets();
  ensureLabInitialized();
  console.log(
    `[IncidentProof AI] KB & Runbooks ready (${kbResult.docCount} docs, ${kbResult.chunkCount} chunks, cached=${kbResult.alreadyIndexed}) | Tickets: ${ticketResult.inserted} | Incident Lab initialized`
  );

  const app = express();
  app.set('trust proxy', 1);
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('X-XSS-Protection', '0');
    next();
  });
  app.use(express.json({ limit: '5mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({
      status: 'ok',
      product: 'IncidentProof AI',
      geminiConfigured: Boolean(process.env.GEMINI_API_KEY),
      geminiModel: GEMINI_MODEL,
      kbDocs: kbResult.docCount,
      kbChunks: kbResult.chunkCount,
    });
  });

  app.use('/api', apiRouter);

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.join(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build output not found.');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`[IncidentProof AI] Server listening on http://0.0.0.0:${PORT}`);
  });
}

bootstrap().catch((err) => {
  console.error('Fatal server startup error:', err);
  process.exit(1);
});
