import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { getProviderStatus } from './server/agent/llmProvider.ts';
import { GEMINI_MODEL, PORT, validateStartupEnv } from './server/config.ts';
import { closeDbSafely, recoverInterruptedWorkflows } from './server/db/database.ts';
import { ensureLabInitialized } from './server/lab/incidentLab.ts';
import { ensureKbIndexed, seedInitialTickets } from './server/rag/ingest.ts';
import { apiRouter } from './server/routes/api.ts';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const isProd = process.env.NODE_ENV === 'production';

async function bootstrap() {
  const envSummary = validateStartupEnv();

  // 1. Index knowledge base & SRE runbooks, seed tickets, and initialize Incident Lab
  const kbResult = ensureKbIndexed(false);
  const ticketResult = seedInitialTickets();
  ensureLabInitialized();
  const initialProvider = await getProviderStatus();
  console.log(
    `[IncidentProof AI] Startup env validated (mode=${envSummary.nodeEnv}, aiProvider=${initialProvider.provider}, model=${initialProvider.model}, available=${initialProvider.available}, freeModel=${initialProvider.openrouter.isFreeModel}, envPasscode=${envSummary.envPasscodeConfigured}) | KB ready (${kbResult.docCount} docs, ${kbResult.chunkCount} chunks, cached=${kbResult.alreadyIndexed}) | Tickets: ${ticketResult.inserted}`
  );
  if (!initialProvider.available && initialProvider.error) {
    console.warn(`[IncidentProof AI] Provider notice (${initialProvider.provider}): ${initialProvider.error}`);
  }

  const app = express();
  app.set('trust proxy', 1);
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    res.setHeader('X-XSS-Protection', '0');
    next();
  });
  app.use(express.json({ limit: '5mb' }));

  app.get('/api/health', async (_req, res) => {
    const providerStatus = await getProviderStatus();
    res.json({
      status: 'ok',
      product: 'IncidentProof AI',
      dbConfigured: envSummary.dbDirReady,
      aiProvider: providerStatus.provider,
      configuredModel: providerStatus.model,
      providerAvailable: providerStatus.available,
      isLocalInference: providerStatus.isLocal,
      providerError: providerStatus.error || null,
      openrouter: {
        configured: providerStatus.openrouter.configured,
        baseUrl: providerStatus.openrouter.baseUrl,
        model: providerStatus.openrouter.model,
        isFreeModel: providerStatus.openrouter.isFreeModel,
        error: providerStatus.openrouter.error || null,
      },
      geminiConfigured: providerStatus.geminiConfigured,
      geminiModel: GEMINI_MODEL,
      kbDocs: kbResult.docCount,
      kbChunks: kbResult.chunkCount,
      uptimeSec: Math.round(process.uptime()),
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

  const recovery = recoverInterruptedWorkflows();
  if (recovery.recoveredApprovals > 0 || recovery.recoveredTickets > 0) {
    console.log(
      `[IncidentProof AI] Startup recovery: ${recovery.recoveredApprovals} interrupted approval(s), ${recovery.recoveredTickets} interrupted ticket(s)`
    );
  }

  const server = app.listen(PORT, '0.0.0.0', () => {
    console.log(`[IncidentProof AI] Server listening on http://0.0.0.0:${PORT}`);
  });

  let shuttingDown = false;
  const gracefulShutdown = (signal: string) => {
    if (shuttingDown) return;
    shuttingDown = true;
    console.log(`[IncidentProof AI] Received ${signal}; draining HTTP/SSE connections and closing SQLite...`);
    const forceTimer = setTimeout(() => {
      closeDbSafely();
      process.exit(0);
    }, 3500);
    forceTimer.unref();

    try {
      server.closeAllConnections?.();
    } catch {
      // Ignore if unavailable
    }
    server.close(() => {
      clearTimeout(forceTimer);
      closeDbSafely();
      process.exit(0);
    });
  };

  process.on('SIGINT', () => gracefulShutdown('SIGINT'));
  process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
}

bootstrap().catch((err) => {
  console.error('Fatal server startup error:', err);
  closeDbSafely();
  process.exit(1);
});
