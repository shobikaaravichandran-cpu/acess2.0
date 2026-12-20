import 'dotenv/config';
import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { GoogleGenAI } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === 'production';

const OBSTACLE_TYPES = [
  'broken_footpath',
  'blocked_ramp',
  'construction',
  'no_footpath',
  'steep_slope',
  'waterlogging',
  'narrow_passage',
] as const;

type ObstacleType = (typeof OBSTACLE_TYPES)[number];

const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
});

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '12mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  app.post('/api/analyze-photo', async (req, res) => {
    try {
      const { imageBase64, mimeType } = req.body ?? {};

      if (typeof imageBase64 !== 'string' || !imageBase64.trim()) {
        res.status(400).json({ error: 'Missing image data for analysis.' });
        return;
      }

      if (!process.env.GEMINI_API_KEY) {
        res.status(503).json({
          error:
            'Photo analysis is unavailable because the API key is not configured. Please pick an obstacle type manually.',
        });
        return;
      }

      const normalizedMime =
        typeof mimeType === 'string' && /^image\/(jpeg|jpg|png|webp|gif)$/i.test(mimeType)
          ? mimeType.toLowerCase() === 'image/jpg'
            ? 'image/jpeg'
            : mimeType.toLowerCase()
          : 'image/jpeg';

      const cleanBase64 = imageBase64.replace(/^data:image\/[a-zA-Z0-9+.-]+;base64,/, '').trim();

      if (cleanBase64.length > 10_000_000) {
        res.status(413).json({ error: 'Image is too large. Please upload a smaller photo.' });
        return;
      }

      const interaction = await ai.interactions.create({
        model: 'gemini-helium',
        store: false,
        system_instruction:
          'You are an urban street accessibility inspector assisting commuters with mobility needs in Coimbatore, India. Classify the primary pedestrian or wheelchair obstacle visible in the photo into exactly one of the allowed obstacleType values, write one clear, factual, single-line description (max 18 words) useful to travelers, and estimate severity (low, medium, high). Do not invent details not visible in the image.',
        input: [
          {
            type: 'image',
            mime_type: normalizedMime,
            data: cleanBase64,
          },
          {
            type: 'text',
            text:
              'Identify the main pedestrian accessibility obstacle in this street photo. Allowed obstacleType values: ' +
              OBSTACLE_TYPES.join(', ') +
              '.',
          },
        ],
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              obstacleType: {
                type: 'string',
                enum: [...OBSTACLE_TYPES],
                description: 'Best matching obstacle category.',
              },
              description: {
                type: 'string',
                description: 'One-line factual description of the visible obstacle (under 18 words).',
              },
              severity: {
                type: 'string',
                enum: ['low', 'medium', 'high'],
                description: 'Estimated severity for a wheelchair user or pedestrian.',
              },
              confidence: {
                type: 'number',
                description: 'Visual classification confidence between 0 and 1.',
              },
            },
            required: ['obstacleType', 'description', 'severity'],
          },
        },
      });

      const rawText = interaction.output_text?.trim();
      if (!rawText) {
        res.status(502).json({
          error: 'Could not interpret the uploaded photo. Please choose an obstacle type manually.',
        });
        return;
      }

      const parsed = JSON.parse(rawText) as {
        obstacleType?: string;
        description?: string;
        severity?: string;
        confidence?: number;
      };

      const validType: ObstacleType = OBSTACLE_TYPES.includes(parsed.obstacleType as ObstacleType)
        ? (parsed.obstacleType as ObstacleType)
        : 'broken_footpath';

      const validSeverity =
        parsed.severity === 'low' || parsed.severity === 'medium' || parsed.severity === 'high'
          ? parsed.severity
          : 'medium';

      res.json({
        obstacleType: validType,
        description:
          typeof parsed.description === 'string' && parsed.description.trim()
            ? parsed.description.trim()
            : 'Visible obstruction affecting safe pedestrian access.',
        severity: validSeverity,
        confidence:
          typeof parsed.confidence === 'number' && parsed.confidence >= 0 && parsed.confidence <= 1
            ? Math.round(parsed.confidence * 100)
            : 78,
      });
    } catch (err: unknown) {
      const errorObj = err as { status?: number; message?: string };
      const status = typeof errorObj?.status === 'number' ? errorObj.status : 500;
      const msg = errorObj?.message || 'Unexpected error analyzing photo.';
      console.error('[/api/analyze-photo] error:', status, msg);

      if (status === 403 || msg.includes('PERMISSION_DENIED') || msg.includes('API_KEY_INVALID')) {
        res.status(403).json({
          error: 'Photo analysis could not authenticate with the API key in Settings > Secrets.',
        });
        return;
      }
      if (status === 429 || msg.includes('RESOURCE_EXHAUSTED')) {
        res.status(429).json({
          error: 'Photo analysis quota is temporarily reached. Please select the obstacle type manually.',
        });
        return;
      }
      res.status(500).json({
        error: 'Unable to analyze photo right now. Please select the obstacle type manually.',
      });
    }
  });

  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (req, res, next) => {
      if (req.path.startsWith('/api/')) {
        next();
        return;
      }
      const indexFile = path.join(distPath, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build output not found. Run npm run build first.');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`AccessMap 2.0 server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
