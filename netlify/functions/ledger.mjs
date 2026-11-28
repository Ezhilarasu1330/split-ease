import { getStore } from '@netlify/blobs';

const STORE_NAME = 'splitease-ledger';
const LEDGER_KEY = 'ledger.json';
const MAX_BODY_BYTES = 5 * 1024 * 1024;

function jsonResponse(status, body) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
    },
  });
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

export default async function ledgerHandler(request) {
  if (request.method !== 'GET' && request.method !== 'PUT') {
    return jsonResponse(405, { error: 'Method not allowed.' });
  }

  try {
    const store = getStore(STORE_NAME);

    if (request.method === 'GET') {
      const ledger = await store.get(LEDGER_KEY, { type: 'json' });
      if (ledger !== null && !isLedger(ledger)) {
        return jsonResponse(500, { error: 'The saved hosted ledger has an invalid format.' });
      }
      return jsonResponse(200, { ledger, storageMode: 'netlify-blobs' });
    }

    const contentLength = Number(request.headers.get('content-length')) || 0;
    if (contentLength > MAX_BODY_BYTES) {
      return jsonResponse(413, { error: 'Ledger data exceeds the 5 MB limit.' });
    }

    const rawBody = await request.text();
    if (new TextEncoder().encode(rawBody).length > MAX_BODY_BYTES) {
      return jsonResponse(413, { error: 'Ledger data exceeds the 5 MB limit.' });
    }

    let ledger;
    try {
      ledger = JSON.parse(rawBody);
    } catch {
      return jsonResponse(400, { error: 'Request body must contain valid JSON.' });
    }
    if (!isLedger(ledger)) {
      return jsonResponse(400, {
        error: 'Ledger must include members, groups, expenses, and settlements arrays.',
      });
    }

    await store.setJSON(LEDGER_KEY, ledger);
    return jsonResponse(200, { saved: true });
  } catch (error) {
    console.error('Unable to access the Netlify Blobs ledger:', error);
    return jsonResponse(500, { error: 'Unable to access the hosted ledger.' });
  }
}
