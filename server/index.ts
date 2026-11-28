// Express server: one process serves the API, the evidence images and the built React app.

import 'dotenv/config';
import path from 'node:path';
import express, { type NextFunction, type Request, type Response } from 'express';
import { createRepository } from './data/repository';
import { BadRequest, createApiRouter } from './routes';

const app = express();
const port = Number(process.env.PORT ?? 3001);
const repo = createRepository();

app.disable('x-powered-by');

app.use('/api', createApiRouter(repo));

// Synthetic evidence images, referenced by relative_path in the evidence index.
app.use('/evidence/images', express.static(path.join(process.cwd(), 'data', 'images'), { maxAge: '1d' }));

// Built React app (npm run build). Any other path returns index.html so the app can load.
const clientDir = path.join(process.cwd(), 'dist', 'client');
app.use(express.static(clientDir));
app.use((req, res, next) => {
  if (req.method !== 'GET') return next();
  res.sendFile(path.join(clientDir, 'index.html'), (err) => {
    if (err) res.status(404).send('Front end not built. Run "npm run build", or use "npm run dev" during development.');
  });
});

// Errors: bad input -> 400 with the reason; anything else -> 500 without internals.
app.use((err: Error, _req: Request, res: Response, _next: NextFunction) => {
  if (err instanceof BadRequest) {
    res.status(400).json({ error: err.message });
    return;
  }
  console.error(err);
  res.status(500).json({ error: 'Something went wrong on the server.' });
});

app.listen(port, () => {
  console.log(`Server on http://localhost:${port} (data source: ${repo.source === 'postgres' ? 'PostgreSQL' : 'CSV files in memory'})`);
});
