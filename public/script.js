// Preços exibidos na tela. Os preços COBRADOS ficam em lib/core.js (mantenha iguais).
const PRODUTOS = [
  { id: "300", nome: "Açaí 300ml", preco: 12.99, img: "images/acai300.png", desc: "Açaí cremoso com banana e granola." },
  { id: "500", nome: "Açaí 500ml", preco: 15.99, img: "images/acai500.png", desc: "Açaí com creme e morangos frescos." },
  { id: "700", nome: "Açaí 700ml", preco: 19.99, img: "images/acai700.png", desc: "Açaí com banana, morango e acompanhamentos." },
];

const brl = (v) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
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

document.addEventListener("DOMContentLoaded", () => {
  const lista = document.querySelector("#lista-cardapio");
  const cardapio = document.querySelector("#cardapio");
  const detalhes = document.querySelector("#detalhes-produto");

  PRODUTOS.forEach((p) => {
    lista.append(
      el("article", { class: "cartao" },
        el("img", { src: p.img, alt: p.nome }),
        el("div", { class: "cartao-corpo" },
          el("h3", {}, p.nome),
          el("p", {}, p.desc),
          el("span", { class: "preco" }, brl(p.preco)),
          el("button", { class: "btn", type: "button", onclick: () => abrir(p) }, "Comprar")
        )
      )
    );
  });

  const mostrarCardapio = () => {
    detalhes.hidden = true;
    cardapio.hidden = false;
    window.scrollTo({ top: 0 });
  };
  document.querySelector("#logo").addEventListener("click", (e) => { e.preventDefault(); mostrarCardapio(); });

  function abrir(p) {
    detalhes.replaceChildren(
      el("button", { class: "voltar", type: "button", onclick: mostrarCardapio }, "← Voltar ao cardápio"),
      el("div", { class: "produto" },
        el("div", { class: "produto-foto" }, el("img", { src: p.img, alt: p.nome })),
        el("div", { class: "produto-info" },
          el("h2", {}, p.nome),
          el("span", { class: "preco" }, brl(p.preco)),
          el("p", { class: "produto-desc" }, p.desc),
          pagamento(p)
        )
      )
    );
    cardapio.hidden = true;
    detalhes.hidden = false;
    window.scrollTo({ top: 0 });
  }

  /* ---------- Pagamento ---------- */
  function pagamento(p) {
    const abaPix = el("button", { class: "aba", role: "tab", id: "aba-pix", "aria-selected": "true", "aria-controls": "painel-pix", type: "button" }, "Pix");
    const abaCartao = el("button", { class: "aba", role: "tab", id: "aba-cartao", "aria-selected": "false", "aria-controls": "painel-cartao", type: "button" }, "Cartão de crédito");
    const painelPix = painelDoPix(p);
    const painelCartao = painelDoCartao(p);
    painelCartao.hidden = true;

    const trocar = (pix) => {
      abaPix.setAttribute("aria-selected", pix);
      abaCartao.setAttribute("aria-selected", !pix);
      painelPix.hidden = !pix;
      painelCartao.hidden = pix;
    };
    abaPix.onclick = () => trocar(true);
    abaCartao.onclick = () => trocar(false);

    return el("div", { class: "pagamento" },
      el("h3", {}, "Forma de pagamento"),
      el("div", { class: "abas", role: "tablist" }, abaPix, abaCartao),
      painelPix, painelCartao
    );
  }

  function novoPedidoId() {
    if (window.crypto && crypto.randomUUID) return crypto.randomUUID();
    return "p" + Date.now().toString(36) + Math.random().toString(36).slice(2, 12);
  }

  function painelDoPix(p) {
    const saida = el("div", { "aria-live": "polite" });
    const btn = el("button", { class: "btn", type: "button" }, `Gerar Pix de ${brl(p.preco)}`);
    // Mesmo id em tentativas repetidas = a Bunni nunca cobra duas vezes o mesmo pedido.
    let pedidoId = novoPedidoId();
    let timer = null;
    const parar = () => { clearInterval(timer); timer = null; };

    const mostrarErro = (msg) =>
      saida.replaceChildren(el("p", { class: "msg erro" }, msg || "Não foi possível gerar o Pix agora. Tente novamente em instantes."));

    const mostrarPago = (idPagamento) => {
      parar();
      btn.hidden = true;
      const destino = "/endereco.html?pedido=" + encodeURIComponent(idPagamento);
      saida.replaceChildren(el("p", { class: "msg ok" }, "✅ Pagamento confirmado! Abrindo a página para você informar o endereço… "),
        el("a", { class: "btn", href: destino }, "Informar endereço de entrega"));
      setTimeout(() => { location.href = destino; }, 1500);
    };

    const mostrarExpirado = () => {
      parar();
      pedidoId = novoPedidoId(); // Pix vencido: o próximo clique cria um novo
      btn.disabled = false;
      btn.hidden = false;
      btn.textContent = "Gerar novo Pix";
      saida.replaceChildren(el("p", { class: "msg erro" }, "Este Pix expirou. Gere um novo para pagar."));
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
          const r = await fetch("/api/pix/" + encodeURIComponent(d.id));
          const s = await r.json();
          if (!saida.isConnected) return parar();
          if (s.pago) mostrarPago(d.id);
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
        const r = await fetch("/api/pix", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ produto: p.id, pedidoId }),
        });
        const d = await r.json().catch(() => null);
        if (!r.ok || !d || !d.copiaECola) throw new Error((d && d.erro) || "");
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
        mostrarErro(e.message);
        btn.disabled = false;
      }
    };
    return el("div", { class: "painel", role: "tabpanel", id: "painel-pix", "aria-labelledby": "aba-pix" },
      el("p", {}, "Gere o código e pague pelo app do seu banco, escaneando o QR Code ou usando o copia e cola."),
      btn, saida);
  }

  const soDigitos = (s) => s.replace(/\D/g, "");
  const luhn = (n) => {
    let soma = 0, dobra = false;
    for (let i = n.length - 1; i >= 0; i--) {
      let d = +n[i];
      if (dobra && (d *= 2) > 9) d -= 9;
      soma += d; dobra = !dobra;
    }
    return n.length >= 13 && soma % 10 === 0;
  };
  const cpfValido = (c) => {
    if (c.length !== 11 || /^(\d)\1+$/.test(c)) return false;
    const dv = (t) => { let s = 0; for (let i = 0; i < t; i++) s += +c[i] * (t + 1 - i); return ((s * 10) % 11) % 10; };
    return dv(9) === +c[9] && dv(10) === +c[10];
  };
  const validadeOk = (v) => {
    const [m, a] = [+v.slice(0, 2), +v.slice(2, 4)];
    if (v.length !== 4 || m < 1 || m > 12) return false;
    const agora = new Date();
    return a + 2000 > agora.getFullYear() || (a + 2000 === agora.getFullYear() && m >= agora.getMonth() + 1);
  };

  function painelDoCartao(p) {
    const campos = [
      { id: "numero", rotulo: "Número do cartão", full: true, ac: "cc-number", max: 19, mask: (d) => d.slice(0, 16).replace(/(.{4})/g, "$1 ").trim(), ok: (d) => luhn(d), erro: "Número de cartão inválido." },
      { id: "nome", rotulo: "Nome impresso no cartão", full: true, ac: "cc-name", text: true, ok: (d, v) => v.trim().split(/\s+/).length >= 2, erro: "Informe o nome completo." },
      { id: "validade", rotulo: "Validade", ac: "cc-exp", max: 5, ph: "MM/AA", mask: (d) => d.slice(0, 4).replace(/^(\d{2})(\d)/, "$1/$2"), ok: (d) => validadeOk(d), erro: "Validade inválida." },
      { id: "cvv", rotulo: "CVV", ac: "cc-csc", max: 4, ph: "123", mask: (d) => d.slice(0, 4), ok: (d) => d.length >= 3, erro: "CVV inválido." },
      { id: "cpf", rotulo: "CPF do titular", full: true, ac: "off", max: 14, ph: "000.000.000-00", mask: (d) => d.slice(0, 11).replace(/(\d{3})(\d)/, "$1.$2").replace(/(\d{3})(\d)/, "$1.$2").replace(/(\d{3})(\d{1,2})$/, "$1-$2"), ok: (d) => cpfValido(d), erro: "CPF inválido." },
    ];
    const refs = {};
    const form = el("form", { class: "form", novalidate: "" });
    campos.forEach((c) => {
      const input = el("input", { id: "c-" + c.id, name: c.id, autocomplete: c.ac, inputmode: c.text ? "text" : "numeric", placeholder: c.ph || "" });
      if (c.max) input.maxLength = c.max;
      const erro = el("small", { id: "e-" + c.id });
      input.setAttribute("aria-describedby", "e-" + c.id);
      if (c.mask) input.addEventListener("input", () => (input.value = c.mask(soDigitos(input.value))));
      input.addEventListener("input", () => { input.removeAttribute("aria-invalid"); erro.textContent = ""; });
      refs[c.id] = { input, erro, c };
      form.append(el("div", { class: "campo" + (c.full ? " full" : "") }, el("label", { for: input.id }, c.rotulo), input, erro));
    });
    const status = el("div", { "aria-live": "polite" });
    form.append(el("button", { class: "btn", type: "submit" }, `Pagar ${brl(p.preco)}`), status);

    form.addEventListener("submit", (e) => {
      e.preventDefault();
      let valido = true;
      Object.values(refs).forEach(({ input, erro, c }) => {
        const ok = c.ok(soDigitos(input.value), input.value);
        input.setAttribute("aria-invalid", !ok);
        if (ok) input.removeAttribute("aria-invalid");
        erro.textContent = ok ? "" : c.erro;
        valido = valido && ok;
      });
      if (!valido) { status.replaceChildren(); return; }
      // Os dados do cartão NÃO são enviados a lugar nenhum aqui: falta conectar o gateway de pagamento.
      status.replaceChildren(el("p", { class: "msg erro" }, "O pagamento por cartão ainda não está disponível. Use o Pix."));
    });

    return el("div", { class: "painel", role: "tabpanel", id: "painel-cartao", "aria-labelledby": "aba-cartao" },
      form, el("p", { class: "seguro" }, "Seus dados são usados somente para este pagamento."));
  }
});
