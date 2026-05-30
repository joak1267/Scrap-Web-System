import express from 'express';
import cors from 'cors';
import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';
import { analyzeCompanyWebsites } from './services/scraperService.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

dotenv.config({ path: path.join(__dirname, '.env') });

const app = express();
const PORT = process.env.PORT || 3001;

app.use(cors({
  origin: '*'
}));
app.use(express.json());

let activeSession = null;
let clients = [];

const broadcast = (data) => {
  clients.forEach(client => {
    client.write(`data: ${JSON.stringify(data)}\n\n`);
  });
};

app.post('/api/search', (req, res) => {
  const { keywords, limit } = req.body;
  
  if (!keywords || !Array.isArray(keywords) || keywords.length === 0) {
    return res.status(400).json({ error: 'Debes ingresar al menos un criterio o nicho para buscar prospectos.' });
  }

  const cleanKeywords = keywords
    .map(k => k.trim())
    .filter(k => k.length > 0);

  if (cleanKeywords.length === 0) {
    return res.status(400).json({ error: 'Ninguna de las entradas proporcionadas es una palabra clave válida.' });
  }

  console.log(`\n=== Iniciando "Scrap Web System" ===`);
  console.log(`Criterios de prospección recibidos: ${cleanKeywords.join(', ')} | Límite: ${limit || 15}`);

  if (activeSession) {
    activeSession.aborted = true;
  }

  activeSession = { aborted: false };

  analyzeCompanyWebsites(cleanKeywords, limit, broadcast, activeSession)
    .then((results) => {
      console.log('[SISTEMA] Análisis masivo completado. Resultados totales:', results.length);
      activeSession = null;
    })
    .catch((err) => {
      console.error('[SISTEMA] Error crítico en la ejecución del scraper:', err.message);
      activeSession = null;
    });

  res.json({ message: 'Análisis iniciado exitosamente.', active: true });
});

app.get('/api/search/stream', (req, res) => {
  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');

  clients.push(res);
  console.log(`[SSE] Cliente conectado. Total clientes: ${clients.length}`);

  res.write(`data: ${JSON.stringify({ type: 'status', message: 'Conectado al stream de ejecución.' })}\n\n`);

  req.on('close', () => {
    clients = clients.filter(client => client !== res);
    console.log(`[SSE] Cliente desconectado. Total clientes: ${clients.length}`);
  });
});

app.post('/api/search/stop', (req, res) => {
  if (activeSession) {
    activeSession.aborted = true;
    activeSession = null;
    console.log(`[SISTEMA] Análisis detenido manualmente por el usuario.`);
    broadcast({ type: 'log', message: `[SISTEMA] Análisis detenido manualmente por el usuario.`, status: 'stopped', leadsCount: 0 });
    return res.json({ message: 'Análisis detenido.', active: false });
  }
  res.json({ message: 'No hay ninguna búsqueda activa.', active: false });
});

app.listen(PORT, () => {
  console.log(`Servidor Express corriendo en http://localhost:${PORT}`);
});
