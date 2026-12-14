import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import path from 'path';
import {fileURLToPath} from 'url';
import {GoogleGenAI, Type} from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const ALLOWED_MIME_TYPES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
]);

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY_MISSING');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

async function startServer() {
  const app = express();
  app.use(express.json({limit: '10mb'}));

  app.post('/api/scan-sheet', async (req, res) => {
    try {
      const {imageBase64, mimeType} = (req.body ?? {}) as {
        imageBase64?: unknown;
        mimeType?: unknown;
      };

      if (typeof imageBase64 !== 'string' || imageBase64.length < 100 || imageBase64.length > 12_000_000) {
        res.status(400).json({error: "Image invalide ou trop volumineuse."});
        return;
      }

      const safeMime =
        typeof mimeType === 'string' && ALLOWED_MIME_TYPES.has(mimeType.toLowerCase())
          ? mimeType.toLowerCase() === 'image/jpg'
            ? 'image/jpeg'
            : mimeType.toLowerCase()
          : 'image/jpeg';

      const ai = getGeminiClient();

      const prompt = [
        'Analyse cette photo d’une feuille manuscrite ou imprimée de dépouillement / consultation algérienne (BTP / marchés publics).',
        'Extrais avec précision les informations suivantes au format JSON :',
        '1. tenderNumber : Le numéro de la consultation en haut (ex : "120/2026"). Chaîne vide si absent.',
        '2. tenderDate : La date au format YYYY-MM-DD (ex : "14/12/2026" -> "2026-12-14"). Chaîne vide si absent.',
        '3. tenderTime : L’heure au format HH:MM si indiquée (ex : "10h00" -> "10:00"). Chaîne vide si absent.',
        '4. wilayaName : Le nom de la wilaya algérienne (ex : "El Taref" -> "El Tarf", "Alger", "Oran", etc.). Chaîne vide si absent.',
        '5. lots : Liste des lots trouvés sur la feuille. Chaque lot contient :',
        '   - lotName : L’intitulé ou désignation soulignée du lot (ex : "Racc MT / BT localité Sebaa...").',
        '   - entries : Liste des entrepreneurs et leurs montants numériques exacts.',
        'Règles strictes pour les nombres :',
        '- Convertis les espaces de milliers et virgules décimales françaises en nombre décimal standard (ex : "19 848 664,50" -> 19848664.5, "24 073 700,00" -> 24073700).',
        '- Ignore les accolades, les mentions "en TTC", "TTC", "DA", et les cadres autour du moins-disant : lis uniquement le nom de l’entrepreneur et son montant exact.',
        '- Vérifie chaque chiffre manuscrit attentivement (distingue 1, 2, 4, 7, 9).',
      ].join('\n');

      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: {
          parts: [
            {
              inlineData: {
                mimeType: safeMime,
                data: imageBase64,
              },
            },
            {text: prompt},
          ],
        },
        config: {
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              tenderNumber: {type: Type.STRING},
              tenderDate: {type: Type.STRING},
              tenderTime: {type: Type.STRING},
              wilayaName: {type: Type.STRING},
              lots: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    lotName: {type: Type.STRING},
                    entries: {
                      type: Type.ARRAY,
                      items: {
                        type: Type.OBJECT,
                        properties: {
                          entrepreneur: {type: Type.STRING},
                          amount: {type: Type.NUMBER},
                        },
                        required: ['entrepreneur', 'amount'],
                      },
                    },
                  },
                  required: ['lotName', 'entries'],
                },
              },
            },
            required: ['tenderNumber', 'tenderDate', 'tenderTime', 'wilayaName', 'lots'],
          },
        },
      });

      const rawText = (response.text ?? '{}').trim();
      const parsed = JSON.parse(rawText) as {
        tenderNumber?: string;
        tenderDate?: string;
        tenderTime?: string;
        wilayaName?: string;
        lots?: Array<{
          lotName?: string;
          entries?: Array<{entrepreneur?: string; amount?: number}>;
        }>;
      };

      res.json({
        tenderNumber: String(parsed.tenderNumber ?? '').trim(),
        tenderDate: String(parsed.tenderDate ?? '').trim(),
        tenderTime: String(parsed.tenderTime ?? '').trim(),
        wilayaName: String(parsed.wilayaName ?? '').trim(),
        lots: Array.isArray(parsed.lots)
          ? parsed.lots.map((l) => ({
              lotName: String(l.lotName ?? '').trim(),
              entries: Array.isArray(l.entries)
                ? l.entries
                    .map((e) => ({
                      entrepreneur: String(e.entrepreneur ?? '').trim(),
                      amount: typeof e.amount === 'number' && Number.isFinite(e.amount) ? e.amount : 0,
                    }))
                    .filter((e) => e.entrepreneur.length > 0 || e.amount > 0)
                : [],
            }))
          : [],
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      console.error('Scan sheet error:', msg);
      if (msg === 'GEMINI_API_KEY_MISSING' || msg.includes('API_KEY_INVALID') || msg.includes('403')) {
        res.status(500).json({
          error: 'Clé API Gemini non configurée dans Settings > Secrets.',
        });
        return;
      }
      if (msg.includes('RESOURCE_EXHAUSTED') || msg.includes('429')) {
        res.status(429).json({
          error: 'Quota Gemini dépassé temporairement. Réessayez dans un instant.',
        });
        return;
      }
      res.status(500).json({
        error: "Impossible de lire la feuille pour le moment. Vérifiez que la photo est nette et réessayez.",
      });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const {createServer: createViteServer} = await import('vite');
    const vite = await createViteServer({
      server: {middlewareMode: true},
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      const indexFile = path.join(distPath, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build not found');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
