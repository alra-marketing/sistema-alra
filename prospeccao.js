/* Prospecção: leads, conversas, reuniões e textos do agente de WhatsApp (tabelas crm_* e prospec_* do Supabase).
   Usa o login e os componentes do index.html (sb, mode, isDirAuth, toast). A tela vive num elemento próprio, que o
   render() do sistema recoloca no lugar: assim a sincronização não apaga o que está sendo digitado. */
const Prospeccao = (() => {
  // Leitura do CSV exportado do Excel ou Google Planilhas.
  const limpo = (s) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]/g, "");
  const NOMES = {
    empresa: ["empresa", "nome", "nomedaempresa", "negocio", "razaosocial", "nomefantasia"],
    telefone: ["telefone", "whatsapp", "celular", "fone", "numero", "tel"],
    contato: ["contato", "responsavel", "decisor", "pessoa", "nomedocontato"],
    nicho: ["nicho", "segmento", "categoria", "tipo", "ramo"],
    bairro: ["bairro"], cidade: ["cidade", "municipio"], instagram: ["instagram", "insta", "rede"],
    observacoes: ["observacoes", "observacao", "obs", "gancho", "notas"],
    origem: ["origem", "fonte"], prioridade: ["prioridade", "tier"],
  };
  const COLUNAS = Object.keys(NOMES);

  function telefoneBr(v) {
    let n = String(v ?? "").replace(/\D/g, "").replace(/^0+/, "");
    if (n.length === 10 || n.length === 11) n = "55" + n;
    return /^55[1-9]\d{9,10}$/.test(n) ? n : null;
  }
  function chave(tel) { // DDD + 8 dígitos, igual ao banco
    const n = tel.slice(2);
    return n.length === 11 && n[2] === "9" ? n.slice(0, 2) + n.slice(3) : n;
  }
  function lerCsv(texto) {
    texto = texto.replace(/^\ufeff/, "");
    const topo = texto.split(/\r?\n/, 1)[0];
    const sep = [";", "\t", ","].reduce((a, b) => (topo.split(b).length > topo.split(a).length ? b : a));
    const linhas = [[]]; let campo = "", aspas = false;
    for (let i = 0; i < texto.length; i++) {
      const c = texto[i];
      if (aspas) { if (c === '"') { if (texto[i + 1] === '"') { campo += '"'; i++; } else aspas = false; } else campo += c; }
      else if (c === '"' && campo === "") aspas = true;
      else if (c === sep) { linhas.at(-1).push(campo); campo = ""; }
      else if (c === "\n") { linhas.at(-1).push(campo); campo = ""; linhas.push([]); }
      else if (c !== "\r") campo += c;
    }
    linhas.at(-1).push(campo);
    return linhas.filter((l) => l.some((c) => c.trim()));
  }
  /** Separa o que entra do que fica de fora, com o motivo e a linha da planilha. */
  function preparar(texto, chavesExistentes) {
    const [topo, ...linhas] = lerCsv(texto);
    if (!topo) return { erro: "A planilha está vazia." };
    const cab = topo.map(limpo), pos = {};
    for (const [campo, nomes] of Object.entries(NOMES)) { const i = nomes.map((n) => cab.indexOf(n)).find((x) => x >= 0); if (i !== undefined) pos[campo] = i; }
    if (pos.empresa === undefined || pos.telefone === undefined) return { erro: "A primeira linha precisa ter as colunas “empresa” e “telefone”." };
    const vistas = new Set(chavesExistentes), bons = [], fora = [];
    linhas.forEach((l, i) => {
      const v = (c) => (pos[c] === undefined ? "" : (l[pos[c]] ?? "").trim());
      const empresa = v("empresa"), telefone = telefoneBr(v("telefone"));
      const motivo = !empresa ? "sem empresa" : !telefone ? "telefone inválido" : vistas.has(chave(telefone)) ? "telefone repetido" : null;
      if (motivo) return fora.push({ linha: i + 2, empresa, motivo });
      vistas.add(chave(telefone));
      const p = v("prioridade").toUpperCase(), lead = { empresa, telefone, prioridade: ["A", "B", "C"].includes(p) ? p : "B" };
      for (const c of ["contato", "nicho", "bairro", "cidade", "instagram", "observacoes", "origem"]) lead[c] = v(c) || null;
      bons.push(lead);
    });
    return { bons, fora };
  }

  const ETAPAS = { novo: "Novo", abordado: "Abordado", conversando: "Conversando", reuniao: "Reunião", proposta: "Proposta", ganho: "Ganho", sem_retorno: "Sem retorno", perdido: "Perdido", nao_contatar: "Não contatar" };
  const PAGINAS = { funil: "Leads", reunioes: "Reuniões", importar: "Importar lista", textos: "Textos do agente", agente: "Controle do agente" };
  let pagina = "funil", leads = [], filtro = "", sujo = false, raiz = null;
  const bd = () => (mode === "demo" ? demo : sb);

/** Cria elementos sem HTML em texto: dados de leads nunca viram código. */
function h(tag, props = {}, ...filhos) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k.startsWith("on")) e.addEventListener(k.slice(2), v);
    else if (k in e && k !== "list") e[k] = v;
    else if (v !== null && v !== false) e.setAttribute(k, v);
  }
  e.append(...filhos.flat().filter((f) => f !== null && f !== undefined && f !== false));
  return e;
}
const quando = (d) => new Date(d).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", weekday: "short", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
async function pedir(consulta) {
  const { data, error } = await consulta;
  if (error) throw new Error(error.code === "23505" ? "Já existe um lead com esse telefone." : error.code === "23514" ? "Confira os valores: algum está fora do permitido." : error.message);
  return data;
}
/** Desativa o botão enquanto trabalha. Dentro da ficha o erro aparece nela, porque o aviso ficaria escondido atrás. */
const acao = (f) => async (ev) => {
  ev.preventDefault();
  const b = ev.submitter ?? ev.currentTarget, ficha = b.closest("dialog"), antigo = ficha?.querySelector(".err");
  antigo?.remove(); b.disabled = true;
  try { await f(ev); } catch (e) { if (ficha?.open) b.parentElement.after(h("p", { className: "err", role: "alert" }, e.message)); else toast(e.message); } finally { b.disabled = false; }
};
let seq = 0;
const rotulado = (rotulo, el, dica, cheio) => { el.id = "pp-" + ++seq; return h("div", { className: "field" + (cheio ? " full" : "") }, h("label", { htmlFor: el.id }, rotulo), dica && h("span", { className: "hint" }, dica), el); };
const campo = (rotulo, name, value, { tag = "input", dica, cheio, ...extra } = {}) => rotulado(rotulo, h(tag, { className: "inp", name, value: value ?? "", ...extra }), dica, cheio ?? tag === "textarea");
const escolha = (rotulo, name, valor, opcoes) => rotulado(rotulo, h("select", { className: "inp", name }, Object.entries(opcoes).map(([v, t]) => h("option", { value: v, selected: v === valor }, t))));
const botao = (texto, onclick, tipo = "") => h("button", { type: onclick ? "button" : "submit", className: "btn " + tipo, onclick: onclick ?? null }, texto);
const vazio = (titulo, texto, ...bts) => h("div", { className: "empty" }, h("b", {}, titulo), h("p", {}, texto), bts.length > 0 && h("div", { className: "row" }, bts));

async function carregar() {
  leads = [];
  for (let i = 0; ; i += 1000) {
    const parte = await pedir(bd().from("crm_leads").select("*").order("prioridade").order("id").range(i, i + 999));
    leads.push(...parte);
    if (parte.length < 1000) return;
  }
}

async function mostrar(p = pagina) {
  if (sujo && !confirm("Há alterações não salvas. Sair sem salvar?")) return;
  sujo = false; pagina = p;
  const corpo = h("div", { className: "pp-corpo" }, h("p", { className: "muted" }, "Carregando…"));
  const estado = h("span", { className: "chip" }, "…");
  raiz.replaceChildren(
    h("div", { className: "spread" }, h("div", {}, h("div", { className: "eyebrow" }, "Comercial"), h("h1", {}, "Prospecção")), estado),
    h("div", { className: "tabs", role: "group", "aria-label": "Seções da prospecção" }, Object.entries(PAGINAS).map(([k, t]) => h("button", { type: "button", "aria-pressed": String(k === p), onclick: () => mostrar(k) }, t))), corpo);
  try {
    const [c] = await pedir(bd().from("prospec_config").select("*"));
    if (!c) throw new Error("configuração do agente não encontrada.");
    estado.textContent = !c.ativo ? "Agente desligado" : c.conectado === false ? "WhatsApp desconectado" : [c.atende_entrada && "Atendimento ligado", `Prospecção ${ritmo(c)}`].filter(Boolean).join(" · ");
    estado.setAttribute("aria-pressed", String(c.ativo && c.conectado !== false));
    const conteudo = await ({ funil, reunioes, importar, textos, agente })[p](c);
    corpo.replaceChildren(...[conteudo].flat().filter(Boolean));
  } catch (e) { corpo.replaceChildren(vazio("Não foi possível carregar", e.message, botao("Tentar de novo", () => mostrar()))); }
}

const ritmo = (c) => !c.prospecta ? "pausada" : c.modo_teste ? "em teste" : "ligada";

async function funil() {
  await carregar();
  if (!leads.length) return vazio("Nenhum lead ainda", "Importe sua lista para o agente ter com quem falar.", botao("Importar lista", () => mostrar("importar"), "primary"), botao("Cadastrar um lead", () => abrirLead(null)));
  const quadro = h("div", { className: "pp-funil" });
  const pintar = () => {
    const t = filtro.toLowerCase();
    const vistos = leads.filter((l) => !t || [l.empresa, l.contato, l.telefone, l.bairro, l.cidade, l.nicho, l.dono, l.origem].some((x) => x?.toLowerCase().includes(t)));
    quadro.replaceChildren(...Object.entries(ETAPAS).map(([e, nome]) => {
      const daqui = vistos.filter((l) => l.etapa === e);
      return h("section", { className: "col" }, h("div", { className: "col-h" }, h("b", {}, nome), h("span", {}, String(daqui.length))), daqui.slice(0, 100).map((l) =>
        h("button", { type: "button", className: "pp-lead", onclick: () => abrirLead(l.id) }, h("b", {}, l.empresa),
          h("span", { className: "muted" }, [l.nicho, l.bairro, "Prioridade " + l.prioridade].filter(Boolean).join(" · ")),
          !l.agente && !["nao_contatar", "perdido", "ganho"].includes(e) && h("span", { className: "chip" }, "Com a equipe"))),
        daqui.length > 100 && h("p", { className: "hint" }, `Mais ${daqui.length - 100}. Use a busca para encontrar.`));
    }));
  };
  pintar();
  return [h("div", { className: "row" }, h("input", { type: "search", className: "inp pp-busca", placeholder: "Buscar por empresa, bairro, telefone…", "aria-label": "Buscar leads", value: filtro, oninput: (e) => { filtro = e.target.value; pintar(); } }),
    botao("Novo lead", () => abrirLead(null)), botao("Atualizar", () => mostrar())), quadro];
}

async function abrirLead(id) {
  try {
    const l = id ? (await pedir(bd().from("crm_leads").select("*").eq("id", id)))[0] : { etapa: "novo", prioridade: "B", agente: true };
    const [c] = id ? await pedir(bd().from("prospec_contatos").select("id,status,resumo").eq("lead_id", id)) : [];
    const [msgs, evs] = await Promise.all([
      c ? pedir(bd().from("prospec_mensagens").select("*").eq("contato_id", c.id).order("id", { ascending: false }).limit(200)) : [],
      id ? pedir(bd().from("crm_eventos").select("*").eq("lead_id", id).order("id", { ascending: false }).limit(20)) : [],
    ]);
    const d = h("dialog", { className: "pp-ficha", "aria-label": l.empresa ?? "Novo lead", onclose: () => d.remove() });
    const pronto = async (t) => { d.close(); toast(t); await mostrar(); };
    const saiu = l.etapa === "nao_contatar";
    const etapas = saiu ? { nao_contatar: ETAPAS.nao_contatar } : ETAPAS;
    d.append(h("div", { className: "pp-lista" },
      h("header", { className: "spread" }, h("div", {}, h("h2", {}, l.empresa ?? "Novo lead"), l.telefone && h("a", { className: "linkbtn", href: "https://wa.me/" + l.telefone, target: "_blank", rel: "noopener" }, "Abrir no WhatsApp")), botao("Fechar", () => d.close())),
      c?.resumo && h("p", {}, c.resumo),
      id && !saiu && h("div", { className: "row" }, botao(l.agente ? "Assumir conversa" : "Devolver ao agente", acao(async () => {
        await pedir(bd().from("crm_leads").update({ agente: !l.agente }).eq("id", id)); await pronto(l.agente ? "A equipe assumiu. O agente não fala mais com este lead." : "Lead devolvido ao agente.");
      })), h("span", { className: "muted" }, l.agente ? "O agente cuida deste lead." : "Só a equipe fala com este lead.")),
      h("form", { className: "card", onsubmit: acao(async (ev) => {
        const v = Object.fromEntries(new FormData(ev.target));
        for (const k in v) v[k] = v[k].trim() || null;
        if (v.telefone && !(v.telefone = telefoneBr(v.telefone))) throw new Error("Telefone inválido. Use DDD e número.");
        if (id) {
          // Envia só o que mudou, para não desfazer o que o agente alterou enquanto a ficha estava aberta.
          for (const k in v) if (v[k] === (l[k] ?? null)) delete v[k];
          if (v.etapa === "nao_contatar" && !confirm("O lead não poderá mais ser contatado, e isso não pode ser desfeito. Continuar?")) return;
          if (Object.keys(v).length) await pedir(bd().from("crm_leads").update(v).eq("id", id));
        } else await pedir(bd().from("crm_leads").insert(v));
        await pronto("Lead salvo.");
      }) },
        h("div", { className: "form" }, campo("Empresa", "empresa", l.empresa, { required: true }), campo("WhatsApp", "telefone", l.telefone, { type: "tel", placeholder: "48 99999-9999", readOnly: Boolean(c) }),
          campo("Pessoa de contato", "contato", l.contato), escolha("Etapa", "etapa", l.etapa, etapas), escolha("Prioridade", "prioridade", l.prioridade, { A: "A", B: "B", C: "C" }),
          campo("Nicho", "nicho", l.nicho), campo("Bairro", "bairro", l.bairro), campo("Cidade", "cidade", l.cidade), campo("Instagram", "instagram", l.instagram),
          campo("Origem do contato", "origem", l.origem), campo("Responsável", "dono", l.dono), campo("Próxima ação", "proxima_acao", l.proxima_acao), campo("Data da próxima ação", "proxima_data", l.proxima_data, { type: "date" })),
        campo("Observações", "observacoes", l.observacoes, { tag: "textarea", dica: "O agente usa para personalizar a conversa." }),
        id && !saiu && h("p", { className: "hint" }, "Mudar a etapa passa o lead para a equipe."),
        h("div", {}, botao("Salvar", null, "primary"))),
      id && h("section", { className: "pp-conversa" }, h("h3", {}, "Conversa"), msgs.length ? msgs.reverse().map((m) => h("div", { className: "pp-fala" + (m.origem === "lead" ? "" : " nossa") },
        m.tipo === "texto" ? m.texto : `[${m.tipo}] ${m.texto}`, h("small", {}, `${{ lead: "Lead", agente: "Agente", equipe: "Equipe" }[m.origem]}, ${quando(m.em)}${m.status === "erro" ? " (falha no envio)" : ""}`))) : h("p", { className: "hint" }, "Ainda sem mensagens.")),
      evs.length > 0 && h("section", {}, h("h3", {}, "Histórico"), evs.map((e) => h("p", { className: "hint" }, `${quando(e.em)}: ${ETAPAS[e.de]} → ${ETAPAS[e.para]} (${e.por})`)))));
    document.body.append(d); d.showModal();
  } catch (e) { toast(e.message); }
}

async function reunioes() {
  const r = await pedir(bd().from("prospec_reunioes").select("inicio,status,prospec_contatos(resumo,crm_leads(id,empresa,telefone))").eq("status", "marcada").gte("inicio", new Date(Date.now() - 3600_000).toISOString()).order("inicio"));
  if (!r.length) return vazio("Nenhuma reunião marcada", "As reuniões que o agente marcar aparecem aqui.");
  return r.map((x) => { const l = x.prospec_contatos.crm_leads; return h("article", { className: "card pp-medio" }, h("div", {}, h("h3", {}, quando(x.inicio)), h("p", {}, l.empresa)), h("p", { className: "muted" }, x.prospec_contatos.resumo), h("div", {}, botao("Abrir lead", () => abrirLead(l.id)))); });
}

async function importar() {
  await carregar();
  const resultado = h("div");
  const ler = async (arq) => {
    if (!arq) return;
    if (!/\.(csv|txt|tsv)$/i.test(arq.name)) return resultado.replaceChildren(h("p", { className: "err" }, "Salve a planilha como CSV e escolha o arquivo de novo."));
    const bytes = await arq.arrayBuffer();
    let texto; try { texto = new TextDecoder("utf-8", { fatal: true }).decode(bytes); } catch { texto = new TextDecoder("windows-1252").decode(bytes); }
    const { erro, bons, fora } = preparar(texto, leads.filter((l) => l.telefone).map((l) => chave(l.telefone)));
    if (erro) return resultado.replaceChildren(h("p", { className: "err" }, erro));
    resultado.replaceChildren(h("div", { className: "card pp-medio" }, h("h3", {}, `${bons.length} prontos para importar, ${fora.length} de fora`),
      bons.length > 0 && h("div", { className: "tbw" }, h("table", {}, h("tr", {}, ["Empresa", "Telefone", "Nicho", "Bairro"].map((t) => h("th", {}, t))), bons.slice(0, 5).map((b) => h("tr", {}, [b.empresa, b.telefone, b.nicho, b.bairro].map((v) => h("td", {}, v ?? "")))))),
      fora.length > 0 && h("details", {}, h("summary", {}, "Ver o que ficou de fora"), fora.slice(0, 200).map((f) => h("p", { className: "muted" }, `Linha ${f.linha}: ${f.empresa || "sem nome"} (${f.motivo})`))),
      bons.length > 0 && h("div", {}, botao(`Importar ${bons.length} leads`, acao(async () => {
        let n = 0;
        for (let i = 0; i < bons.length; i += 200) n += (await pedir(bd().from("crm_leads").upsert(bons.slice(i, i + 200), { onConflict: "chave", ignoreDuplicates: true }).select("id"))).length;
        toast(`${n} leads importados.`); await mostrar("funil");
      }), "primary"))));
  };
  const modelo = URL.createObjectURL(new Blob(["\ufeff" + COLUNAS.join(";") + "\r\n"], { type: "text/csv" }));
  return [h("div", { className: "card pp-medio" }, h("h2", {}, "Importar leads"),
    h("p", {}, "No Excel ou Google Planilhas, salve como CSV. As colunas “empresa” e “telefone” são obrigatórias. Quanto melhores as observações, mais pessoal fica a abordagem."),
    rotulado("Arquivo CSV", h("input", { className: "inp", type: "file", accept: ".csv,.txt,.tsv", onchange: (e) => ler(e.target.files[0]) })), h("a", { className: "linkbtn", href: modelo, download: "modelo-leads.csv" }, "Baixar planilha modelo")), resultado];
}


  const salvarConfig = async (v, aviso) => {
    if (!(await pedir(bd().from("prospec_config").update(v).eq("id", true).select("id"))).length) throw new Error("Só a Diretoria pode mudar o agente.");
    sujo = false; toast(aviso); await mostrar();
  };
  const soAdmin = () => isDirAuth() || mode === "demo";
  const avisoLeitura = () => !soAdmin() && h("p", { className: "muted" }, "Você pode ver, mas só a Diretoria pode mudar o agente.");
  /** Formulário que avisa se houver mudança não salva e fica só para leitura para quem não é da Diretoria. */
  const formulario = (salvar, ...filhos) => h("form", { className: "card pp-medio", oninput: () => { sujo = true; }, onsubmit: acao(salvar) }, h("fieldset", { className: "pp-limpo", disabled: !soAdmin() }, ...filhos));

  const TEXTOS = {
    oferta: ["O que o agente sabe sobre a agência", "Quem é a Alra, para quem trabalha e o que acontece na reunião. Ele só afirma o que estiver escrito aqui ou em Dúvidas.", 3000],
    texto_tom: ["Jeito de falar", "Tom e tamanho das mensagens.", 1500],
    texto_abordagem: ["Primeira mensagem", "Como abrir a conversa. O agente escreve uma mensagem diferente para cada lead seguindo esta orientação.", 3000],
    texto_resposta: ["Quando a pessoa responde à prospecção", "Como conduzir até a reunião.", 3000],
    texto_entrada: ["Quando a pessoa chama primeiro", "Para quem vem de anúncio, indicação ou do site: como receber, o que perguntar e quando convidar para a reunião.", 3000],
    texto_followup: ["Quando a pessoa não responde", "Como retomar o contato dias depois.", 3000],
    texto_duvidas: ["Dúvidas e objeções", "Escreva a pergunta e a resposta certa. Ex.: “Já tenho agência”: podemos mostrar uma ideia sem compromisso.", 8000],
    texto_confirmacao: ["Confirmação da reunião", "Enviada exatamente assim. Mantenha {quando} e {link}; {minutos} é opcional.", 1000],
  };
  async function textos(c) {
    const anteriores = c.textos_anteriores;
    const atuais = () => Object.fromEntries(Object.keys(TEXTOS).map((k) => [k, c[k]]));
    return [formulario(async (ev) => {
      const f = new FormData(ev.target), v = Object.fromEntries(Object.keys(TEXTOS).map((k) => [k, f.get(k).replace(/\r\n/g, "\n").trim()]));
      for (const k in v) if (!v[k] && k !== "texto_duvidas") throw new Error(`Preencha “${TEXTOS[k][0]}”.`);
      if (!v.texto_confirmacao.includes("{quando}") || !v.texto_confirmacao.includes("{link}")) throw new Error("A confirmação precisa ter {quando} e {link}.");
      if (Object.keys(v).every((k) => v[k] === c[k])) { sujo = false; return toast("Nada mudou."); }
      await salvarConfig({ ...v, textos_anteriores: atuais() }, "Textos salvos. Já valem para as próximas mensagens.");
    }, h("div", {}, h("h2", {}, "Textos do agente"), h("p", { className: "muted" }, "São orientações: o agente adapta a cada conversa.")), avisoLeitura(),
      Object.entries(TEXTOS).map(([k, [rotulo, dica, max]]) => campo(rotulo, k, c[k], { tag: "textarea", dica, maxLength: max, rows: 3 })),
      h("div", { className: "row" }, botao("Salvar textos", null, "primary"), anteriores && botao("Voltar à versão anterior", acao(async () => {
        if (confirm("Trocar os textos atuais pela versão anterior?")) await salvarConfig({ ...anteriores, textos_anteriores: atuais() }, "Versão anterior restaurada.");
      })))),
      h("section", { className: "card pp-medio" }, h("h2", {}, "O que não muda"), h("ul", { className: "pp-regras" }, ["Ele sempre se apresenta como assistente virtual e avisa que a pessoa pode pedir para não receber mensagens.", "Quem pede para sair não é mais contatado.", "Preço, desconto, percentual e links não são enviados: a conversa passa para a equipe.", "Ele não inventa resultados, clientes ou números."].map((t) => h("li", {}, t))))];
  }

async function agente(c) {
  const hoje = new Date(new Date().toLocaleDateString("sv", { timeZone: "America/Sao_Paulo" }) + "T00:00:00-03:00").toISOString();
  const [feitos, falhas] = await Promise.all([pedir(bd().from("prospec_contatos").select("id").gte("criado_em", hoje).eq("entrada", false).neq("status", "sem_whatsapp")), pedir(bd().from("prospec_execucoes").select("em,erro").not("erro", "is", null).order("id", { ascending: false }).limit(5))]);
  const lista = (s) => String(s ?? "").split(/[,\s]+/).filter(Boolean);
  const fone = (t) => { const n = telefoneBr(t); if (!n) throw new Error(`Telefone inválido: ${t}`); return n; };
  const falta = [!c.link_reuniao && "o link da reunião", !c.alerta_telefone && "o WhatsApp que recebe os avisos"].filter(Boolean);
  return [h("section", { className: "card pp-medio" }, h("h2", {}, c.ativo ? "Agente ligado" : "Agente desligado"),
      c.ativo && c.conectado === false && h("p", { className: "err" }, "O WhatsApp está desconectado. Leia o QR code de novo no painel da Z-API."),
      h("p", { className: "muted" }, falta.length ? `Para ligar, preencha abaixo ${falta.join(" e ")}.` : `Prospecção ${ritmo(c)}: ${feitos.length} de ${c.limite_diario} abordagens hoje.`),
      !falta.length && h("p", { className: "muted" }, c.atende_entrada ? "Atendimento ligado: responde a qualquer hora quem chamar primeiro." : "Atendimento desligado: quem chamar primeiro não é respondido nem cadastrado."),
      avisoLeitura(), soAdmin() && h("div", {}, !c.ativo && falta.length ? null : botao(c.ativo ? "Desligar agente" : "Ligar agente", acao(async () => {
        if (!c.ativo && ((c.prospecta && !c.modo_teste) || c.atende_entrada) && !confirm("O agente vai começar a falar com pessoas reais. Ligar?")) return;
        await salvarConfig({ ativo: !c.ativo }, c.ativo ? "Agente desligado." : "Agente ligado.");
      }), c.ativo ? "danger" : "primary"))),
    formulario(async (ev) => {
      const f = new FormData(ev.target), n = (k) => Number(f.get(k)), modo_teste = f.has("modo_teste"), prospecta = f.has("prospecta"), atende_entrada = f.has("atende_entrada");
      if (c.ativo && prospecta && !modo_teste && (c.modo_teste || !c.prospecta) && !confirm("O agente está ligado e vai começar a abordar leads reais. Continuar?")) return;
      if (c.ativo && atende_entrada && !c.atende_entrada && !confirm("O agente vai responder qualquer pessoa que chamar neste número, a qualquer hora. Continuar?")) return;
      const horas = lista(f.get("horarios_reuniao"));
      if (!horas.length || horas.some((x) => !/^([01]\d|2[0-3]):[0-5]\d$/.test(x))) throw new Error("Escreva os horários como 10:00, 14:30.");
      const feriados = lista(f.get("feriados")).map((x) => { const m = x.match(/^(\d{2})\/(\d{2})\/(\d{4})$/); if (!m) throw new Error("Escreva os feriados como 25/12/2027."); return `${m[3]}-${m[2]}-${m[1]}`; });
      const link = f.get("link_reuniao").trim();
      if (link && !/^https:\/\//.test(link)) throw new Error("O link da reunião precisa começar com https://");
      await salvarConfig({ modo_teste, prospecta, atende_entrada, telefones_teste: lista(f.get("telefones_teste").replace(/[-() ]/g, "")).map(fone), alerta_telefone: f.get("alerta_telefone").trim() ? fone(f.get("alerta_telefone")) : null, link_reuniao: link || null,
        limite_diario: n("limite_diario"), intervalo_min: n("intervalo_min"), hora_inicio: n("hora_inicio"), hora_fim: n("hora_fim"), max_followups: n("max_followups"), dias_followup: n("dias_followup"), duracao_min: n("duracao_min"), horarios_reuniao: horas, feriados }, "Configuração salva.");
    }, h("h2", {}, "Configuração"),
      h("label", { className: "row" }, h("input", { type: "checkbox", name: "atende_entrada", checked: c.atende_entrada }), "Atender quem chama primeiro (anúncios, indicação, site)"),
      h("label", { className: "row" }, h("input", { type: "checkbox", name: "prospecta", checked: c.prospecta }), "Prospecção: abordar leads da lista e retomar contato"),
      h("label", { className: "row" }, h("input", { type: "checkbox", name: "modo_teste", checked: c.modo_teste }), "Prospecção em modo de teste: só com os números abaixo"),
      campo("Números de teste, separados por vírgula", "telefones_teste", c.telefones_teste.join(", ")),
      h("div", { className: "form" }, campo("WhatsApp que recebe os avisos", "alerta_telefone", c.alerta_telefone, { type: "tel" }), campo("Link da reunião", "link_reuniao", c.link_reuniao, { type: "url" })),
      h("div", { className: "form" }, campo("Abordagens por dia", "limite_diario", c.limite_diario, { type: "number", min: 0, max: 40, required: true }), campo("Minutos entre abordagens", "intervalo_min", c.intervalo_min, { type: "number", min: 5, required: true }),
        campo("Começa às (hora)", "hora_inicio", c.hora_inicio, { type: "number", min: 7, max: 20, required: true }), campo("Termina às (hora)", "hora_fim", c.hora_fim, { type: "number", min: 8, max: 21, required: true }),
        campo("Follow-ups", "max_followups", c.max_followups, { type: "number", min: 0, max: 3, required: true }), campo("Dias entre follow-ups", "dias_followup", c.dias_followup, { type: "number", min: 1, required: true }),
        campo("Duração da reunião (min)", "duracao_min", c.duracao_min, { type: "number", min: 5, required: true })),
      campo("Horários para reunião", "horarios_reuniao", c.horarios_reuniao.join(", "), { required: true }),
      campo("Feriados", "feriados", c.feriados.map((x) => x.split("-").reverse().join("/")).join(", "), { placeholder: "25/12/2027" }),
      h("div", {}, botao("Salvar", null, "primary"))),
    falhas.length > 0 && h("section", { className: "card pp-medio" }, h("h2", {}, "Últimas falhas"), falhas.map((f) => h("p", { className: "muted" }, `${quando(f.em)}: ${f.erro}`)))].filter(Boolean);
}

  /** Banco de mentira para o modo demonstração: só o que esta tela usa, só na memória. */
  const demo = (() => {
    const dia = (n, hora = 10) => { const d = new Date(); d.setDate(d.getDate() + n); d.setHours(hora, 0, 0, 0); return d.toISOString(); };
    const L = (id, empresa, etapa, nicho, bairro, x = {}) => ({ id, empresa, etapa, nicho, bairro, cidade: "Florianópolis", telefone: "554890000000" + id, prioridade: "B", agente: true, ...x });
    const T = {
      crm_leads: [L(1, "Studio Aurora", "reuniao", "Pilates", "Trindade", { prioridade: "A", contato: "Helena" }), L(2, "Box Maré", "conversando", "Crossfit", "Campeche"), L(3, "Clínica Vértice", "conversando", "Fisioterapia", "Centro", { agente: false }), L(4, "Yoga do Lago", "abordado", "Yoga", "Lagoa"), L(5, "Academia Pulso", "novo", "Academia", "Estreito"), L(6, "Verde Prato", "novo", "Alimentação saudável", "Itacorubi", { prioridade: "C" })],
      crm_eventos: [{ id: 1, lead_id: 1, de: "conversando", para: "reuniao", por: "agente", em: dia(0) }],
      prospec_contatos: [{ id: 1, lead_id: 1, status: "agendado", resumo: "Quer encher as turmas da manhã. Aceitou uma conversa de 20 minutos.", criado_em: dia(0), entrada: false }],
      prospec_mensagens: [["agente", "Oi! Sou o assistente virtual da Alra Wellness. Vi que vocês têm turmas de pilates na Trindade. Faz sentido uma conversa online rápida? Se preferir não receber mensagens, é só me dizer."], ["lead", "Pode ser, amanhã às 10h?"], ["agente", "Combinado, amanhã às 10h!"]].map(([origem, texto], i) => ({ id: i + 1, contato_id: 1, origem, texto, tipo: "texto", status: "ok", em: dia(0) })),
      prospec_reunioes: [], prospec_execucoes: [],
      prospec_config: [{ id: true, ativo: true, modo_teste: true, prospecta: true, atende_entrada: false, conectado: true, telefones_teste: ["5548900000001"], alerta_telefone: "5548900000002", link_reuniao: "https://calendar.app.google/exemplo", limite_diario: 15, intervalo_min: 20, hora_inicio: 9, hora_fim: 18, max_followups: 2, dias_followup: 3, duracao_min: 20, horarios_reuniao: ["10:00", "14:00"], feriados: [], textos_anteriores: null,
        oferta: "Agência de marketing para negócios de bem-estar.", texto_tom: "Conversa entre profissionais, frases curtas.", texto_abordagem: "Observação específica sobre o negócio e convite para conversar.", texto_resposta: "Responder primeiro ao que a pessoa disse e depois oferecer horários.", texto_entrada: "Agradecer o contato, entender o que a pessoa busca e convidar para a reunião.", texto_followup: "Um ângulo novo e curto, sem cobrar.", texto_duvidas: "", texto_confirmacao: "Combinado, {quando}! O link é este: {link}" }],
    };
    T.prospec_reunioes.push({ id: 1, contato_id: 1, inicio: dia(1), status: "marcada", prospec_contatos: { resumo: T.prospec_contatos[0].resumo, crm_leads: T.crm_leads[0] } });
    const de = (t) => {
      const filtros = []; let mudar = null, novos = null, ordem = null, faixa = null;
      const q = { select: () => q, eq: (k, v) => (filtros.push((x) => x[k] === v), q), neq: (k, v) => (filtros.push((x) => x[k] !== v), q), gte: (k, v) => (filtros.push((x) => x[k] >= v), q), not: (k) => (filtros.push((x) => x[k] != null), q),
        order: (k, o) => (ordem = [k, o?.ascending === false ? -1 : 1], q), limit: (n) => (faixa = [0, n - 1], q), range: (a, b) => (faixa = [a, b], q),
        update: (v) => (mudar = v, q), insert: (v) => (novos = [v].flat(), q), upsert: (v) => (novos = v, q),
        then: (ok) => {
          if (novos) { novos = novos.map((v, i) => ({ etapa: "novo", prioridade: "B", agente: true, ...v, id: T[t].length + i + 1 })); T[t].push(...novos); return ok({ data: novos, error: null }); }
          let r = T[t].filter((x) => filtros.every((f) => f(x)));
          if (mudar) r.forEach((x) => Object.assign(x, mudar));
          if (ordem) r = r.toSorted((a, b) => (a[ordem[0]] > b[ordem[0]] ? 1 : a[ordem[0]] < b[ordem[0]] ? -1 : 0) * ordem[1]);
          return ok({ data: structuredClone(faixa ? r.slice(faixa[0], faixa[1] + 1) : r), error: null });
        } };
      return q;
    };
    return { from: de };
  })();

  /** Chamado pelo render(): recoloca a tela no lugar. Ao voltar de outra seção, busca os dados de novo, a menos que haja texto não salvo. */
  let visivel = false;
  function montar(vaga) {
    const nova = !raiz;
    if (nova) raiz = h("div", { className: "pp" });
    vaga.replaceWith(raiz);
    if (nova || (!visivel && !sujo)) mostrar();
    visivel = true;
  }
  window.addEventListener("beforeunload", (ev) => { if (sujo) { ev.preventDefault(); ev.returnValue = ""; } });
  return { montar, saiu: () => { visivel = false; } };
})();
