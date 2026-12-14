// Preços exibidos na tela. Os preços COBRADOS ficam em lib/core.js (mantenha iguais).
// O "id" é o tamanho em ml (usado para calcular o preço por 100 ml).
const PRODUTOS = [
  { id: "300", nome: "Açaí 300ml", preco: 12.99, img: "images/acai300.png", desc: "Açaí cremoso com banana e granola." },
  { id: "500", nome: "Açaí 500ml", preco: 15.99, img: "images/acai500.png", desc: "Açaí com creme e morangos frescos." },
  { id: "700", nome: "Açaí 700ml", preco: 19.99, img: "images/acai700.png", desc: "Açaí com banana, morango e acompanhamentos." },
];
const melhorCusto = PRODUTOS.reduce((a, b) => (a.preco / a.id < b.preco / b.id ? a : b));

const brl = (v) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const soDigitos = (s) => s.replace(/\D/g, "");
const el = (tag, attrs = {}, ...filhos) => {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === "class") n.className = v;
    else if (k.startsWith("on")) n.addEventListener(k.slice(2), v);
    else n.setAttribute(k, v);
  }
  n.append(...filhos);
  return n;
};

// Fala com o servidor (cookie de sessão vai junto automaticamente).
async function api(metodo, url, corpo) {
  let r;
  try {
    r = await fetch(url, { method: metodo, headers: { "Content-Type": "application/json" }, body: metodo === "POST" ? JSON.stringify(corpo || {}) : undefined });
  } catch { throw new Error("Sem conexão com o servidor. Verifique sua internet."); }
  const d = await r.json().catch(() => null);
  if (!r.ok || !d || d.ok === false) {
    const e = new Error((d && d.erro) || "Não foi possível completar agora. Tente novamente.");
    e.status = r.status;
    throw e;
  }
  return d;
}

const MASCARAS = {
  telefone: (d) => d.slice(0, 11).replace(/^(\d{2})(\d)/, "($1) $2").replace(/(\d{4,5})(\d{4})$/, "$1-$2"),
  cep: (d) => d.slice(0, 8).replace(/^(\d{5})(\d)/, "$1-$2"),
};

document.addEventListener("DOMContentLoaded", async () => {
  const $ = (s) => document.querySelector(s);
  const vistas = { inicio: $("#vista-inicio"), conta: $("#vista-conta"), produto: $("#vista-produto") };
  const areaConta = $("#area-conta");
  let cliente = null;   // quem está logado
  let escolhido = null; // produto que a pessoa clicou em "Comprar"

  const ir = (nome) => {
    for (const [k, v] of Object.entries(vistas)) v.hidden = k !== nome;
    window.scrollTo({ top: 0 });
  };

  /* ---------- topo: Entrar / Criar conta / Olá, Fulano ---------- */
  function desenharTopo() {
    if (cliente) {
      areaConta.replaceChildren(
        el("span", { class: "ola" }, "Olá, " + cliente.nome.split(" ")[0]),
        el("button", { class: "link", type: "button", onclick: sair }, "Sair")
      );
    } else {
      areaConta.replaceChildren(
        el("button", { class: "link", type: "button", onclick: () => { escolhido = null; abrirConta("entrar"); } }, "Entrar"),
        el("button", { class: "btn btn-banana btn-p", type: "button", onclick: () => { escolhido = null; abrirConta("criar"); } }, "Criar conta")
      );
    }
  }
  async function sair() {
    try { await api("POST", "/api/conta/sair"); } catch { /* sai mesmo assim na tela */ }
    cliente = null; escolhido = null;
    desenharTopo(); ir("inicio");
  }

  /* ---------- cardápio ---------- */
  const lista = $("#lista-cardapio");
  PRODUTOS.forEach((p, i) => {
    const prox = PRODUTOS[i + 1];
    lista.append(
      el("article", { class: "cartao" + (p === melhorCusto ? " destaque" : "") },
        el("div", { class: "cartao-foto" },
          el("img", { src: p.img, alt: p.nome, loading: "lazy" }),
          el("span", { class: "selo-preco" }, brl(p.preco)),
          ...(p === melhorCusto ? [el("span", { class: "faixa" }, "Melhor custo por ml")] : [])
        ),
        el("div", { class: "cartao-corpo" },
          el("h3", {}, p.nome),
          el("p", {}, p.desc),
          el("span", { class: "por-ml" }, `${brl((p.preco / p.id) * 100)} a cada 100 ml`),
          ...(prox ? [el("p", { class: "upsell" }, `Por mais ${brl(prox.preco - p.preco)}, você leva ${prox.id - p.id} ml a mais.`)] : []),
          el("button", { class: "btn", type: "button", onclick: () => comprar(p) }, "Comprar")
        )
      )
    );
  });
  const noCardapio = (e) => { e.preventDefault(); ir("inicio"); $("#cardapio").scrollIntoView(); };
  $("#nav-cardapio").addEventListener("click", noCardapio);
  $("#logo").addEventListener("click", (e) => { e.preventDefault(); ir("inicio"); });

  // Comprar: sem conta -> cria a conta primeiro; com conta -> vai direto para o pagamento.
  function comprar(p) {
    escolhido = p;
    if (cliente) abrirProduto(p);
    else abrirConta("criar");
  }

  /* ---------- conta (criar / entrar) ---------- */
  function campo(f) {
    const input = el("input", { id: "f-" + f.id, name: f.id, type: f.tipo || "text", autocomplete: f.ac || "off", placeholder: f.ph || "" });
    if (f.max) input.maxLength = f.max;
    if (f.inputmode) input.setAttribute("inputmode", f.inputmode);
    if (f.mascara) input.addEventListener("input", () => (input.value = MASCARAS[f.mascara](soDigitos(input.value))));
    if (f.id === "estado") input.addEventListener("input", () => (input.value = input.value.replace(/[^a-zA-Z]/g, "").toUpperCase()));
    return { id: f.id, input, bloco: el("div", { class: "campo" + (f.full ? " full" : "") }, el("label", { for: input.id }, f.rotulo), input) };
  }

  function formulario(modo) {
    const criar = modo === "criar";
    const defs = criar
      ? [
          "Seus dados",
          { id: "nome", rotulo: "Nome completo", full: true, ac: "name" },
          { id: "email", rotulo: "E-mail", tipo: "email", full: true, ac: "email" },
          { id: "telefone", rotulo: "WhatsApp / telefone", full: true, ac: "tel", inputmode: "numeric", mascara: "telefone", ph: "(00) 00000-0000" },
          { id: "senha", rotulo: "Crie uma senha (mínimo 8 caracteres)", tipo: "password", full: true, ac: "new-password" },
          "Onde entregar",
          { id: "cep", rotulo: "CEP", ac: "postal-code", inputmode: "numeric", mascara: "cep", ph: "00000-000" },
          { id: "numero", rotulo: "Número", ph: "123 ou S/N" },
          { id: "rua", rotulo: "Rua", full: true, ac: "address-line1" },
          { id: "complemento", rotulo: "Complemento (opcional)", full: true, ac: "address-line2" },
          { id: "bairro", rotulo: "Bairro", full: true },
          { id: "cidade", rotulo: "Cidade", ac: "address-level2" },
          { id: "estado", rotulo: "Estado (UF)", max: 2, ph: "MG", ac: "address-level1" },
          { id: "referencia", rotulo: "Ponto de referência (opcional)", full: true },
        ]
      : [
          { id: "email", rotulo: "E-mail", tipo: "email", full: true, ac: "email" },
          { id: "senha", rotulo: "Senha", tipo: "password", full: true, ac: "current-password" },
        ];

    const campos = {};
    const form = el("form", { class: "form", novalidate: "" });
    defs.forEach((d) => {
      if (typeof d === "string") return form.append(el("h3", {}, d));
      const c = campo(d);
      campos[d.id] = c.input;
      form.append(c.bloco);
    });
    const mostrar = el("input", { type: "checkbox", id: "f-mostrar" });
    mostrar.addEventListener("change", () => (campos.senha.type = mostrar.checked ? "text" : "password"));
    campos.senha.closest(".campo").after(el("label", { class: "mostrar", for: "f-mostrar" }, mostrar, "Mostrar senha"));

    if (criar) { // CEP preenche rua, bairro e cidade sozinho (ViaCEP); se falhar, é só digitar
      campos.cep.addEventListener("input", async () => {
        const d = soDigitos(campos.cep.value);
        if (d.length !== 8) return;
        try {
          const j = await (await fetch(`https://viacep.com.br/ws/${d}/json/`)).json();
          if (j.erro) return;
          campos.rua.value = j.logradouro || campos.rua.value;
          campos.bairro.value = j.bairro || campos.bairro.value;
          campos.cidade.value = j.localidade || campos.cidade.value;
          campos.estado.value = j.uf || campos.estado.value;
          campos.numero.focus();
        } catch { /* sem internet para o ViaCEP: preenche à mão */ }
      });
    }

    const aviso = el("div", { "aria-live": "polite", class: "aviso" });
    const botao = el("button", { class: "btn", type: "submit" }, criar ? (escolhido ? "Criar conta e ir para o pagamento" : "Criar conta") : "Entrar");
    form.append(aviso, botao);

    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      const corpo = {};
      Object.entries(campos).forEach(([k, i]) => (corpo[k] = i.value));
      botao.disabled = true;
      aviso.replaceChildren();
      try {
        const d = await api("POST", criar ? "/api/conta/criar" : "/api/conta/entrar", corpo);
        cliente = d.cliente;
        desenharTopo();
        if (escolhido) abrirProduto(escolhido);
        else { ir("inicio"); $("#cardapio").scrollIntoView(); }
      } catch (err) {
        aviso.replaceChildren(el("p", { class: "msg erro", role: "alert" }, err.message));
        botao.disabled = false;
      }
    });
    return form;
  }

  function abrirConta(modo, aviso) {
    const criar = modo === "criar";
    const lateral = el("aside", { class: "conta-lateral" },
      el("h2", {}, criar ? (escolhido ? "Falta só criar sua conta" : "Crie sua conta") : "Que bom ver você de novo"),
      ...(escolhido ? [el("div", { class: "pedindo" },
        el("img", { src: escolhido.img, alt: "" }),
        el("div", {}, "Seu pedido", el("strong", {}, escolhido.nome), brl(escolhido.preco)))] : []),
      el("ul", {},
        el("li", {}, "Sem código por e-mail ou SMS"),
        el("li", {}, "Seu endereço fica salvo para os próximos pedidos"),
        el("li", {}, "Pagamento no Pix, confirmado automaticamente")
      )
    );
    const troca = el("p", { class: "troca" }, criar ? "Já tem conta? " : "Ainda não tem conta? ",
      el("button", { class: "link", type: "button", onclick: () => abrirConta(criar ? "entrar" : "criar") }, criar ? "Entrar" : "Criar conta"));
    vistas.conta.replaceChildren(el("div", { class: "conta" }, lateral,
      el("section", { class: "conta-form" },
        el("h2", {}, criar ? "Seus dados e endereço" : "Entrar na sua conta"),
        el("p", {}, criar ? "Leva cerca de 1 minuto. Depois é só pagar." : "Use o e-mail e a senha que você cadastrou."),
        ...(aviso ? [el("p", { class: "msg erro", role: "alert" }, aviso)] : []),
        formulario(modo), troca)));
    ir("conta");
    const primeiro = vistas.conta.querySelector("input");
    if (primeiro) primeiro.focus({ preventScroll: true });
  }

  /* ---------- produto + pagamento Pix ---------- */
  function abrirProduto(p) {
    const c = cliente;
    const endereco = `${c.rua}, ${c.numero}${c.complemento ? " (" + c.complemento + ")" : ""} — ${c.bairro}, ${c.cidade}/${c.estado} · CEP ${MASCARAS.cep(c.cep)}`;
    vistas.produto.replaceChildren(
      el("button", { class: "voltar", type: "button", onclick: () => { ir("inicio"); $("#cardapio").scrollIntoView(); } }, "← Voltar ao cardápio"),
      el("div", { class: "produto" },
        el("div", { class: "produto-foto" }, el("img", { src: p.img, alt: p.nome })),
        el("div", { class: "produto-info" },
          el("h2", {}, p.nome),
          el("span", { class: "preco" }, brl(p.preco)),
          el("span", { class: "por-ml" }, `${brl((p.preco / p.id) * 100)} a cada 100 ml`),
          el("p", { class: "produto-desc" }, p.desc),
          el("div", { class: "entrega-box" }, el("strong", {}, "Entregar em"), endereco),
          painelDoPix(p, endereco)
        )
      )
    );
    ir("produto");
  }

  function novoPedidoId() {
    if (window.crypto && crypto.randomUUID) return crypto.randomUUID();
    return "p" + Date.now().toString(36) + Math.random().toString(36).slice(2, 12);
  }

  function painelDoPix(p, endereco) {
    const saida = el("div", { "aria-live": "polite" });
    const btn = el("button", { class: "btn", type: "button" }, `Gerar Pix de ${brl(p.preco)}`);
    // Mesmo id em tentativas repetidas = a Bunni nunca cobra duas vezes o mesmo pedido.
    let pedidoId = novoPedidoId();
    let timer = null;
    const parar = () => { clearInterval(timer); timer = null; };

    const mostrarErro = (msg) => saida.replaceChildren(el("p", { class: "msg erro", role: "alert" }, msg || "Não foi possível gerar o Pix agora. Tente novamente em instantes."));

    const mostrarPago = () => {
      parar();
      btn.hidden = true;
      saida.replaceChildren(
        el("p", { class: "msg ok" }, "✅ Pagamento confirmado! Recebemos o seu pedido e vamos entregar em: " + endereco),
        el("button", { class: "btn btn-sec", type: "button", onclick: () => { ir("inicio"); $("#cardapio").scrollIntoView(); } }, "Pedir mais um")
      );
    };

    const mostrarExpirado = () => {
      parar();
      pedidoId = novoPedidoId(); // Pix vencido: o próximo clique cria um novo
      btn.disabled = false;
      btn.hidden = false;
      btn.textContent = "Gerar novo Pix";
      saida.replaceChildren(el("p", { class: "msg erro", role: "alert" }, "Este Pix expirou. Gere um novo para pagar."));
    };

    function acompanhar(d) {
      const situacao = el("p", { class: "pix-situacao" }, "Aguardando pagamento…");
      const relogio = el("span", { class: "pix-relogio" });
      situacao.append(" ", relogio);
      const fim = d.expiraEm ? new Date(d.expiraEm).getTime() : NaN;
      let consultando = false;

      const consultar = async () => {
        if (!saida.isConnected) return parar(); // saiu desta tela
        if (consultando) return;
        consultando = true;
        try {
          const s = await api("GET", "/api/pix/" + encodeURIComponent(d.id));
          if (!saida.isConnected) return parar();
          if (s.pago) mostrarPago();
          else if (s.status === "expired") mostrarExpirado();
        } catch { /* falha de rede passageira: tenta de novo no próximo ciclo */ }
        finally { consultando = false; }
      };

      const tic = () => {
        if (!saida.isConnected) return parar();
        if (isNaN(fim)) return;
        const seg = Math.max(0, Math.floor((fim - Date.now()) / 1000));
        relogio.textContent = `(expira em ${String(Math.floor(seg / 60)).padStart(2, "0")}:${String(seg % 60).padStart(2, "0")})`;
        if (seg === 0) consultar();
      };

      tic();
      let ciclos = 0;
      timer = setInterval(() => { tic(); if (++ciclos % 4 === 0) consultar(); }, 1000);
      return situacao;
    }

    btn.onclick = async () => {
      btn.disabled = true;
      parar();
      saida.replaceChildren();
      try {
        const d = await api("POST", "/api/pix", { produto: p.id, pedidoId });
        if (!d.copiaECola) throw new Error("");
        const codigo = el("textarea", { readonly: "", "aria-label": "Pix copia e cola" });
        codigo.value = d.copiaECola;
        const copiar = el("button", { class: "btn btn-sec", type: "button" }, "Copiar código Pix");
        copiar.onclick = async () => {
          try { await navigator.clipboard.writeText(d.copiaECola); }
          catch { codigo.select(); document.execCommand("copy"); }
          copiar.textContent = "Código copiado!";
        };
        saida.replaceChildren(el("div", { class: "pix-resultado" },
          ...(d.qrCode ? [el("img", { src: d.qrCode, alt: "QR Code do Pix" })] : []),
          codigo, copiar, acompanhar(d)));
        btn.hidden = true;
      } catch (e) {
        if (e.status === 401) { // sessão venceu: volta para entrar e retoma a compra
          cliente = null; desenharTopo(); escolhido = p;
          return abrirConta("entrar", "Sua sessão terminou. Entre novamente para continuar.");
        }
        mostrarErro(e.message);
        btn.disabled = false;
      }
    };
    return el("div", { class: "pagamento" },
      el("h3", {}, "Pagamento por Pix"),
      el("div", {}, el("p", {}, "Gere o código e pague pelo app do seu banco, escaneando o QR Code ou usando o copia e cola."), btn, saida)
    );
  }

  /* ---------- início: já está logado? ---------- */
  try {
    const d = await api("GET", "/api/conta/eu");
    if (d.logado) cliente = d.cliente;
  } catch { /* segue deslogado */ }
  desenharTopo();
});
