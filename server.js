// server.js — roda o site no seu PC: node server.js  (na Vercel isso NÃO é usado: valem as funções em /api)
const http = require('http');
const fs = require('fs');
const path = require('path');

// ---------- .env ----------
try {
  const txt = fs.readFileSync(path.join(__dirname, '.env'), 'utf8');
  for (const linha of txt.split(/\r?\n/)) {
    const m = linha.match(/^\s*([A-Za-z0-9_]+)\s*=\s*(.*?)\s*$/);
    if (m && !m[1].startsWith('#') && !(m[1] in process.env)) {
      process.env[m[1]] = m[2].replace(/^["']|["']$/g, '');
    }
  }
} catch { /* sem .env: usa variáveis do sistema */ }

const core = require('./lib/core');
const PORT = Number(process.env.PORT || 3000);

if (!core.API_KEY || core.API_KEY === 'cole_sua_chave_aqui') {
  console.error('\n[ERRO] Falta a chave da API.\nCrie o arquivo .env (copie o .env.example) e preencha BUNNI_API_KEY.\n');
  process.exit(1);
}

// ---------- Servidor HTTP ----------
const PUBLIC = path.join(__dirname, 'public');
const TIPOS = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.svg': 'image/svg+xml',
  '.webp': 'image/webp', '.ico': 'image/x-icon', '.gif': 'image/gif',
};

function responder(res, status, obj) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(obj));
}

function lerCorpo(req) {  // lê o JSON enviado pelo navegador
  return new Promise((resolve, reject) => {
    let dados = '';
    req.on('data', (c) => {
      dados += c;
      if (dados.length > 20000) { reject(core.erro(413, 'Corpo muito grande.')); req.destroy(); }
    });
    req.on('end', () => {
      try { resolve(dados ? JSON.parse(dados) : {}); } catch { reject(core.erro(400, 'JSON inválido.')); }
    });
    req.on('error', reject);
  });
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  try {
    if (req.method === 'POST' && url.pathname === '/api/pix') {
      return responder(res, 200, { ok: true, ...(await core.criarPix(await lerCorpo(req))) });
    }
    if (req.method === 'POST' && url.pathname === '/api/endereco') {
      return responder(res, 200, { ok: true, ...(await core.salvarEndereco(await lerCorpo(req))) });
    }
    let m;
    if (req.method === 'GET' && (m = url.pathname.match(/^\/api\/pedido\/([^/]+)$/))) {
      if (!/^[0-9a-fA-F-]{8,64}$/.test(m[1])) throw core.erro(400, 'ID inválido.');
      return responder(res, 200, { ok: true, ...(await core.infoPedido(m[1])) });
    }
    if (req.method === 'GET' && (m = url.pathname.match(/^\/api\/pix\/([^/]+)$/))) {
      return responder(res, 200, { ok: true, ...(await core.statusPix(m[1])) });
    }
    if (url.pathname.startsWith('/api/')) throw core.erro(404, 'Rota não encontrada.');

    // arquivos estáticos (o seu site)
    if (req.method !== 'GET' && req.method !== 'HEAD') throw core.erro(405, 'Método não permitido.');
    let arq = path.normalize(decodeURIComponent(url.pathname));
    if (arq.endsWith(path.sep) || arq === '.') arq = path.join(arq, 'index.html');
    const completo = path.join(PUBLIC, arq);
    if (!completo.startsWith(PUBLIC + path.sep)) throw core.erro(403, 'Acesso negado.');
    fs.readFile(completo, (err, conteudo) => {
      if (err) { res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }); return res.end('Não encontrado'); }
      res.writeHead(200, { 'Content-Type': TIPOS[path.extname(completo).toLowerCase()] || 'application/octet-stream' });
      res.end(conteudo);
    });
  } catch (e) {
    const status = e.status && e.status >= 400 && e.status < 600 ? e.status : 500;
    if (status >= 500) console.error('[erro]', e.message);
    responder(res, status, { ok: false, erro: e.message || 'Erro inesperado.', codigo: e.code });
  }
});

server.listen(PORT, async () => {
  console.log(`Site rodando em http://localhost:${PORT}`);
  try {
    await core.bunni('GET', '/v1/status');
    const w = await core.obterCarteira();
    console.log(`Chave da Bunni Pay OK. Carteira: ${w}`);
    if (!core.supabaseAtivo) console.log('[AVISO] Supabase não configurado: o Pix funciona, mas o endereço NÃO será salvo. Veja o LEIAME.txt.');
    else { await core.sb('GET', 'pedidos?select=id&limit=1'); console.log('Supabase OK (tabela "pedidos" encontrada).'); }
  } catch (e) {
    console.error(`[AVISO] Problema na inicialização: ${e.message}`);
    console.error('Confira a chave no .env e se ela tem as permissões: account:read, wallets:read, payments:create, payments:read.');
  }
});
