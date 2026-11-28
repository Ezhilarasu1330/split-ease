import { randomUUID } from 'node:crypto';
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';

const ledgerFile = path.resolve(process.cwd(), 'data', 'ledger.json');

function sendJson(res, status, body) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.end(JSON.stringify(body));
}

async function readRequestJson(req) {
  const chunks = [];
  let size = 0;

  for await (const chunk of req) {
    size += chunk.length;
    if (size > 5 * 1024 * 1024) {
      const error = new Error('Ledger data exceeds the 5 MB limit.');
      error.statusCode = 413;
      throw error;
    }
    chunks.push(chunk);
  }

  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    const error = new Error('Request body must contain valid JSON.');
    error.statusCode = 400;
    throw error;
  }
}

function isLedger(value) {
  return (
    value &&
    typeof value === 'object' &&
    Array.isArray(value.members) &&
    Array.isArray(value.groups) &&
    Array.isArray(value.expenses) &&
    Array.isArray(value.settlements)
  );
}

async function handleLedgerRequest(req, res) {
  if (req.method === 'GET') {
    try {
      const content = await readFile(ledgerFile, 'utf8');
      const ledger = JSON.parse(content);
      if (!isLedger(ledger)) {
        sendJson(res, 500, { error: 'The saved ledger JSON has an invalid format.' });
        return;
      }
      sendJson(res, 200, { ledger, storageMode: 'local-json' });
    } catch (error) {
      if (error.code === 'ENOENT') {
        sendJson(res, 200, { ledger: null, storageMode: 'local-json' });
        return;
      }
      if (error instanceof SyntaxError) {
        sendJson(res, 500, { error: 'The saved ledger.json file contains invalid JSON.' });
        return;
      }
      throw error;
    }
    return;
  }

  if (req.method === 'PUT') {
    const body = await readRequestJson(req);
    if (!isLedger(body)) {
      sendJson(res, 400, { error: 'Ledger must include members, groups, expenses, and settlements arrays.' });
      return;
    }

    await mkdir(path.dirname(ledgerFile), { recursive: true });
    const temporaryFile = `${ledgerFile}.${randomUUID()}.tmp`;
    try {
      await writeFile(temporaryFile, `${JSON.stringify(body, null, 2)}\n`, 'utf8');
      await rename(temporaryFile, ledgerFile);
    } catch (error) {
      await rm(temporaryFile, { force: true }).catch(() => {});
      throw error;
    }
    sendJson(res, 200, { saved: true });
    return;
  }

  res.setHeader('Allow', 'GET, PUT');
  sendJson(res, 405, { error: 'Method not allowed.' });
}

export function ledgerApiPlugin() {
  const middleware = (req, res) => {
    handleLedgerRequest(req, res).catch((error) => {
      if (res.headersSent) {
        res.destroy(error);
        return;
      }
      sendJson(res, error.statusCode || 500, { error: error.message || 'Unable to access the ledger JSON file.' });
    });
  };

  return {
    name: 'splitease-ledger-json-api',
    configureServer(server) {
      server.middlewares.use('/api/ledger', middleware);
    },
    configurePreviewServer(server) {
      server.middlewares.use('/api/ledger', middleware);
    },
  };
}
