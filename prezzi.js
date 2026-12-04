// Prezzi delle crypto, letti dal telefono dal servizio pubblico CoinPaprika (gratuito, senza chiave, uso personale).
// Si chiede SEMPRE lo stesso elenco, qualunque cosa possieda il proprietario: non parte nessun dato suo.
// Fondi ed ETF NON passano da qui: il loro valore si scrive a mano.
'use strict';

export const CRYPTO = [
  ['BTC', 'btc-bitcoin', 'Bitcoin'], ['ETH', 'eth-ethereum', 'Ethereum'], ['USDT', 'usdt-tether', 'Tether'], ['XRP', 'xrp-xrp', 'XRP'],
  ['BNB', 'bnb-binance-coin', 'BNB'], ['SOL', 'sol-solana', 'Solana'], ['USDC', 'usdc-usd-coin', 'USD Coin'], ['DOGE', 'doge-dogecoin', 'Dogecoin'],
  ['ADA', 'ada-cardano', 'Cardano'], ['TRX', 'trx-tron', 'TRON'], ['LINK', 'link-chainlink', 'Chainlink'], ['AVAX', 'avax-avalanche', 'Avalanche'],
  ['DOT', 'dot-polkadot', 'Polkadot'], ['LTC', 'ltc-litecoin', 'Litecoin']
];
export const OGNI_MS = 15 * 60 * 1000;
export const VECCHIO_MS = 2 * 60 * 60 * 1000;
const CHIAVE = 'soldi.prezzi-crypto'; // fuori dai dati: non finisce nella copia di sicurezza

// Sigla della crypto di una posizione, o null. Trade Republic usa codici «XF000BTC0017»; un fondo con un codice vero non conta.
export function cryptoDi(p) {
  const isin = p.isin || '';
  if (isin && !isin.startsWith('XF')) return null;
  const nome = String(p.nome || '').replace(isin, '').trim().toLowerCase();
  const c = CRYPTO.find(([s, , n]) => (isin && new RegExp('^XF000' + s + '\\d+$').test(isin)) || nome === n.toLowerCase() || nome === s.toLowerCase());
  return c ? c[0] : null;
}

export async function scarica(prendi = (...a) => fetch(...a)) {
  const out = {};
  await Promise.all(CRYPTO.map(async ([sigla, id]) => {
    try {
      const r = await prendi(`https://api.coinpaprika.com/v1/tickers/${id}?quotes=EUR`, { referrerPolicy: 'no-referrer', credentials: 'omit' });
      if (!r.ok) return;
      const j = await r.json();
      const prezzo = j && j.quotes && j.quotes.EUR && j.quotes.EUR.price, il = j && j.last_updated;
      if (Number.isFinite(prezzo) && prezzo > 0 && !Number.isNaN(Date.parse(il))) out[sigla] = { prezzo, il };
    } catch { /* senza rete resta l'ultimo prezzo letto */ }
  }));
  return out;
}

export function salvati() {
  try { return JSON.parse(localStorage.getItem(CHIAVE)) || {}; } catch { return {}; }
}

let ultimoTentativo = 0, inCorso = false;
// Legge i prezzi al massimo ogni 15 minuti. true = ci sono prezzi nuovi.
export async function aggiorna() {
  if (inCorso || Date.now() - ultimoTentativo < OGNI_MS) return false;
  inCorso = true; ultimoTentativo = Date.now();
  try {
    const nuovi = await scarica();
    if (!Object.keys(nuovi).length) return false;
    const prima = salvati(), dopo = { ...prima, ...nuovi };
    try { localStorage.setItem(CHIAVE, JSON.stringify(dopo)); } catch { return false; }
    return JSON.stringify(prima) !== JSON.stringify(dopo);
  } finally { inCorso = false; }
}

export const vecchio = (il, ora = Date.now()) => ora - Date.parse(il) > VECCHIO_MS;

// «Prezzo delle 14:45» oppure «Prezzo del 3 dicembre alle 14:45».
export function quandoPrezzo(il, ora = new Date()) {
  const d = new Date(il), hm = d.toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' });
  return d.toDateString() === ora.toDateString() ? `Prezzo delle ${hm}` : `Prezzo del ${d.toLocaleDateString('it-IT', { day: 'numeric', month: 'long' })} alle ${hm}`;
}
