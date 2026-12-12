// lib/core.js — lógica compartilhada (usada pelo server.js local e pelas funções da Vercel em /api)
// As chaves vêm de variáveis de ambiente: no seu PC (arquivo .env) ou no painel da Vercel.

const API_URL = (process.env.BUNNI_API_URL || 'https://api.bunnipay.com.br').replace(/\/$/, '');
const API_KEY = (process.env.BUNNI_API_KEY || '').trim();
const SUPABASE_URL = (process.env.SUPABASE_URL || '').trim().replace(/\/$/, '');
const SUPABASE_KEY = (process.env.SUPABASE_SECRET_KEY || '').trim();
const supabaseAtivo = Boolean(SUPABASE_URL && SUPABASE_KEY && !SUPABASE_KEY.includes('...'));
// ---------- CATÁLOGO (preços ficam AQUI, no servidor) ----------
// Os ids são os mesmos do public/script.js. Preço em CENTAVOS (1299 = R$ 12,99).
// O navegador só envia o "id" do produto: assim ninguém consegue alterar o preço.
// IMPORTANTE: se mudar um preço aqui, mude também no public/script.js (é o que aparece na tela).
const PRODUTOS = {
  '300': { nome: 'Açaí 300ml', centavos: 1299 },
  '500': { nome: 'Açaí 500ml', centavos: 1599 },
  '700': { nome: 'Açaí 700ml', centavos: 1999 },
};

// ---------- Cliente da Bunni Pay ----------
async function bunni(metodo, caminho, { corpo, idem } = {}) {
  if (!API_KEY || API_KEY === 'cole_sua_chave_aqui') throw erro(500, 'BUNNI_API_KEY não configurada.');
  const headers = { 'X-API-Key': API_KEY };
  if (corpo) headers['Content-Type'] = 'application/json';
  if (idem) headers['Idempotency-Key'] = idem;

  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 20000);
  try {
    const r = await fetch(API_URL + caminho, {
      method: metodo,
      headers,
      body: corpo ? JSON.stringify(corpo) : undefined,
      signal: ctrl.signal,
    });
    const json = await r.json().catch(() => null);
    if (!r.ok || !json || json.success === false) {
      const e = new Error(json?.error?.message || `Erro HTTP ${r.status} da Bunni Pay`);
      e.status = r.status;
      e.code = json?.error?.code;
      throw e;
    }
    return json.data;
  } catch (e) {
    if (e.name === 'AbortError') {
      const t = new Error('A Bunni Pay demorou para responder. Tente novamente.');
      t.status = 504;
      throw t;
    }
    throw e;
  } finally {
    clearTimeout(timer);
  }
}

// ---------- Supabase (banco de dados) — só no servidor, a chave secreta nunca vai para o navegador ----------
async function sb(metodo, caminho, { corpo, prefer } = {}) {
  if (!supabaseAtivo) throw erro(503, 'O banco de dados (Supabase) ainda não foi configurado no .env.');
  const headers = { apikey: SUPABASE_KEY, 'Content-Type': 'application/json' };
  if (SUPABASE_KEY.startsWith('eyJ')) headers.Authorization = 'Bearer ' + SUPABASE_KEY; // chave antiga (JWT)
  if (prefer) headers.Prefer = prefer;
  const r = await fetch(`${SUPABASE_URL}/rest/v1/${caminho}`, {
    method: metodo, headers, body: corpo ? JSON.stringify(corpo) : undefined,
    signal: AbortSignal.timeout(15000),
  });
  const txt = await r.text();
  const json = txt ? JSON.parse(txt) : null;
  if (!r.ok) throw erro(502, 'Supabase: ' + (json?.message || `HTTP ${r.status}`) + (json?.hint ? ` (${json.hint})` : ''));
  return json;
}

// Cria a linha do pedido quando o Pix é gerado (se já existir, não mexe).
async function registrarPedido(pg, item, pedidoId) {
  try {
    await sb('POST', 'pedidos?on_conflict=pagamento_id', {
      prefer: 'resolution=ignore-duplicates,return=minimal',
      corpo: [{ pagamento_id: pg.id, pedido_ref: pedidoId, produto_id: item.id, produto_nome: item.nome,
                valor_centavos: pg.amountCents ?? item.centavos }],
    });
  } catch (e) { console.error('[supabase] não salvei o pedido:', e.message); } // não derruba a venda
}

// Marca como pago (uma vez só por pagamento; não desfaz status que você mudar no painel).
const jaMarcados = new Set();
async function marcarPago(id) {
  if (!supabaseAtivo || jaMarcados.has(id)) return;
  const agora = new Date().toISOString();
  try {
    await sb('POST', 'pedidos?on_conflict=pagamento_id', { prefer: 'resolution=ignore-duplicates,return=minimal', corpo: [{ pagamento_id: id, status: 'pago', pago_em: agora }] });
    await sb('PATCH', `pedidos?pagamento_id=eq.${id}&status=eq.aguardando_pagamento`, { prefer: 'return=minimal', corpo: { status: 'pago', pago_em: agora } });
    jaMarcados.add(id);
  } catch (e) { console.error('[supabase] não marquei como pago:', e.message); }
}

// A carteira (walletId) é descoberta sozinha pela chave: você não precisa configurar.
let walletId = process.env.BUNNI_WALLET_ID || null;
async function obterCarteira() {
  if (walletId) return walletId;
  const d = await bunni('GET', '/v1/wallets');
  const lista = Array.isArray(d) ? d : d.items || [];
  const w = lista.find((i) => i.isPrimary) || lista[0];
  if (!w) throw new Error('Carteira principal não encontrada na sua conta Bunni Pay.');
  walletId = w.id;
  return walletId;
}

// ---------- Rotas da API ----------
const reIdem = /^[A-Za-z0-9_-]{8,128}$/;
const reUuid = /^[0-9a-fA-F-]{8,64}$/;

function erro(status, msg) {
  const e = new Error(msg);
  e.status = status;
  return e;
}

function dadosPix(p) {
  const pix = p.pix || {};
  return {
    copyPaste: p.copyPaste ?? pix.copyPaste ?? null,
    qrSvg: p.qrSvg ?? pix.qrSvg ?? null,
    expiresAt: p.expiresAt ?? pix.expiresAt ?? null,
  };
}

// Converte o QR da Bunni (SVG) num endereço que o <img> do site entende.
function qrParaImg(qr) {
  if (!qr || typeof qr !== 'string') return null;
  const t = qr.trim();
  if (t.startsWith('<svg')) return 'data:image/svg+xml;base64,' + Buffer.from(t, 'utf8').toString('base64');
  if (t.startsWith('data:image/')) return t;
  return null;
}

// Formato que o site (public/script.js) espera receber.
function paraSite(id, valor, pix) {
  return { id, valor, copiaECola: pix.copyPaste, qrCode: qrParaImg(pix.qrSvg), expiraEm: pix.expiresAt };
}

// POST /api/pix  { produto: "500", pedidoId: "..." }
async function criarPix(body) {
  const { pedidoId, produto } = body || {};
  if (!reIdem.test(String(pedidoId || ''))) throw erro(400, 'pedidoId inválido.');
  const base = PRODUTOS[String(produto)];
  if (!base) throw erro(400, 'Produto desconhecido.');
  const item = { id: String(produto), ...base };
  const wid = await obterCarteira();

  // A mesma Idempotency-Key devolve a MESMA cobrança se o cliente repetir o pedido.
  const pg = await bunni('POST', '/v1/payments', {
    idem: pedidoId,
    corpo: {
      amountCents: item.centavos,
      walletId: wid,
      description: `Rei do Açaí - ${item.nome} (pedido ${pedidoId.slice(0, 8)})`.slice(0, 140),
      externalReference: pedidoId,
    },
  });

  let pix = dadosPix(pg);
  // Os dados do Pix podem demorar um instante para aparecer: consulta algumas vezes.
  for (let i = 0; i < 4 && !pix.copyPaste; i++) {
    await new Promise((r) => setTimeout(r, 1200));
    try {
      const extra = await bunni('GET', `/v1/payments/${encodeURIComponent(pg.id)}/pix`);
      pix = { ...pix, ...Object.fromEntries(Object.entries(dadosPix(extra)).filter(([, v]) => v)) };
    } catch { /* tenta de novo */ }
  }
  if (!pix.copyPaste) throw erro(502, 'O Pix ainda não ficou pronto. Tente novamente em instantes.');

  await registrarPedido(pg, item, pedidoId);
  return paraSite(pg.id, pg.amountCents ?? item.centavos, pix);
}

// GET /api/pix/:id  -> situação do pagamento
async function statusPix(id) {
  if (!reUuid.test(id)) throw erro(400, 'ID inválido.');
  const d = await bunni('GET', `/v1/payments/${encodeURIComponent(id)}/status`);
  // Só considera pago quando a Bunni confirma "paid" (e o crédito, se o campo vier na resposta).
  const creditoOk = !('creditedAt' in d) || d.creditedAt != null;
  if (d.status === 'paid' && creditoOk) await marcarPago(id);
  return {
    id,
    status: d.status,
    pago: d.status === 'paid' && creditoOk,
    creditedAt: d.creditedAt ?? null,
    creditedCents: d.creditedCents ?? null,
  };
}

// GET /api/pedido/:id -> a página de endereço só libera depois que a Bunni confirma o pagamento
async function infoPedido(id) {
  const st = await statusPix(id);
  if (!st.pago) return { pago: false, status: st.status };
  let linha = null;
  try { linha = (await sb('GET', `pedidos?pagamento_id=eq.${id}&select=produto_nome,valor_centavos,endereco_em&limit=1`))?.[0]; } catch { /* sem banco: segue sem resumo */ }
  return { pago: true, produto: linha?.produto_nome ?? null, valor: linha?.valor_centavos ?? st.creditedCents ?? null, enderecoEnviado: Boolean(linha?.endereco_em) };
}

const limpar = (v, max) => String(v ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
const digitos = (v) => String(v ?? '').replace(/\D/g, '');

// POST /api/endereco
async function salvarEndereco(b) {
  const id = String(b?.pagamentoId || '');
  if (!reUuid.test(id)) throw erro(400, 'Pedido inválido.');
  const e = {
    cliente_nome: limpar(b.nome, 100), telefone: digitos(b.telefone), cep: digitos(b.cep),
    rua: limpar(b.rua, 120), numero: limpar(b.numero, 10), complemento: limpar(b.complemento, 60),
    bairro: limpar(b.bairro, 80), cidade: limpar(b.cidade, 80), estado: limpar(b.estado, 2).toUpperCase(),
    referencia: limpar(b.referencia, 120),
  };
  if (e.cliente_nome.split(' ').length < 2) throw erro(400, 'Informe seu nome completo.');
  if (!/^\d{10,11}$/.test(e.telefone)) throw erro(400, 'Telefone inválido (use DDD + número).');
  if (!/^\d{8}$/.test(e.cep)) throw erro(400, 'CEP inválido.');
  if (e.rua.length < 2 || e.bairro.length < 2 || e.cidade.length < 2) throw erro(400, 'Preencha rua, bairro e cidade.');
  if (!e.numero) throw erro(400, 'Informe o número (ou S/N).');
  if (!/^[A-Z]{2}$/.test(e.estado)) throw erro(400, 'Estado inválido (use a sigla, ex.: MG).');

  const st = await statusPix(id);                       // confere na Bunni, não confia no navegador
  if (!st.pago) throw erro(402, 'O pagamento ainda não foi confirmado.');
  await marcarPago(id);
  const linhas = await sb('PATCH', `pedidos?pagamento_id=eq.${id}`, { prefer: 'return=representation', corpo: { ...e, endereco_em: new Date().toISOString() } });
  if (!linhas?.length) throw erro(500, 'Não consegui localizar o pedido para salvar o endereço.');
  return {};
}


module.exports = { erro, bunni, sb, obterCarteira, criarPix, statusPix, infoPedido, salvarEndereco, supabaseAtivo, API_KEY };
