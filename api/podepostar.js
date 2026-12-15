// Integração com o Pode Postar. ?tipo=
//   dash (padrão): dashboard do Início (resumo do dia, atividades recentes e status dos conteúdos)
//   entregas: conteúdos do mês atual e do próximo, por cliente, com mídia (checklist automático e escopo × entregue)
//   cliente&id=<id no Pode Postar>: resumo, métricas de 90 dias e pedidos de ajuste (ficha do cliente)
//   fila: tarefas abertas da pessoa logada (ligada pelo ppId do cadastro em Pessoas)
//   desempenho&mes=AAAA-MM: desempenho individual pelas tarefas do Pode Postar (Dashboards)
// Lê o Pode Postar pelo servidor MCP dele, com a chave em PODEPOSTAR_TOKEN (variável de ambiente na Vercel).
// A chave nunca vai ao navegador. Só membros da equipe logados recebem os dados.
const db = require("./_supa");
const PP_URL = "https://api.podepostarapp.com/functions/v1/mcp-podepostar";
const TZ = "-03:00"; // horário de Brasília (sem horário de verão)
const CACHE_MS = 5 * 60 * 1000; // o Pode Postar limita ~40 chamadas por minuto
let cache = null;
const caches = {}; // entregas, cliente:<id>, fila:<pessoa>
async function memo(key, ms, fn) { const c = caches[key]; if (c && Date.now() - c.em < ms) return c.dados; const dados = await fn(); caches[key] = { em: Date.now(), dados }; return dados; }

const low = s => String(s || "").trim().toLowerCase();
const ymdBR = d => new Date(new Date(d).getTime() - 3 * 3600e3).toISOString().slice(0, 10);
const addDays = (ymd, n) => { const d = new Date(ymd + "T12:00:00Z"); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const clean = (s, n) => String(s == null ? "" : s).replace(/\s+/g, " ").trim().slice(0, n);

async function pp(name, args) {
  const tok = db.pick("PODEPOSTAR_TOKEN");
  if (!tok) throw Object.assign(new Error("A chave do Pode Postar não está configurada (PODEPOSTAR_TOKEN na Vercel)."), { code: 503 });
  for (let tent = 0; tent < 3; tent++) {
    const r = await fetch(PP_URL, { method: "POST", headers: { Authorization: `Bearer ${tok}`, "Content-Type": "application/json", Accept: "application/json, text/event-stream" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } }) });
    if (!r.ok) throw new Error(`Pode Postar respondeu ${r.status}.`);
    let txt = await r.text();
    if (/^\s*(event|data):/m.test(txt)) txt = txt.split("\n").filter(l => l.startsWith("data:")).map(l => l.slice(5)).join("");
    const d = JSON.parse(txt), res = d.result || {};
    if (d.error) throw new Error(`Pode Postar: ${d.error.message || "erro"}`);
    const j = JSON.parse(((res.content || [])[0] || {}).text || "{}");
    if (j.retry_after) { await new Promise(ok => setTimeout(ok, Math.min(20, +j.retry_after || 5) * 1000)); continue; }
    if (res.isError || j.erro) throw new Error(`Pode Postar: ${j.erro || "erro na consulta"}`);
    return j;
  }
  throw new Error("Pode Postar ocupado; tente de novo em um minuto.");
}

async function todos(args, max) {
  let itens = [], off = 0;
  for (let i = 0; i < (max || 12) && off != null; i++) {
    const j = await pp("buscar_conteudos", { ...args, limite: 100, offset: off });
    itens = itens.concat(j.itens || []);
    off = (j.itens || []).length ? j.proximo_offset : null;
  }
  return itens;
}
const ymBR = d => ymdBR(d).slice(0, 7);
async function entregas() {
  const hoje = ymdBR(Date.now()), de = hoje.slice(0, 8) + "01";
  const [y, m] = hoje.slice(0, 7).split("-").map(Number), fim = new Date(Date.UTC(y, m + 1, 0)).toISOString().slice(0, 10); // último dia do mês seguinte
  // Período dividido em blocos de ~10 dias buscados em paralelo (cada busca é paginada de 100 em 100).
  const blocos = []; for (let a = de; a <= fim; a = addDays(a, 10)) { const b = addDays(a, 9) < fim ? addDays(a, 9) : fim; blocos.push([a, b]); }
  const itens = [].concat(...await Promise.all(blocos.map(([a, b]) => todos({ de: `${a}T00:00:00${TZ}`, ate: `${b}T23:59:59${TZ}` }))));
  // Mídia: só falta conferir nos rascunhos e ajustes daqui para frente (o resto já foi para aprovação com mídia).
  const conferir = itens.filter(x => ["rascunho", "em_ajuste"].includes(x.status) && x.publicacao !== "publicado" && ymdBR(x.data) >= hoje).map(x => x.id);
  const midia = {};
  const lotes = []; for (let i = 0; i < conferir.length; i += 30) lotes.push(conferir.slice(i, i + 30));
  for (let i = 0; i < lotes.length; i += 4) await Promise.all(lotes.slice(i, i + 4).map(async l => { const j = await pp("ver_conteudos", { conteudo_ids: l }); (j.itens || []).forEach(x => { midia[x.id] = (x.midias || []).length > 0; }); }));
  return { geradoEm: new Date().toISOString(), de, ate: fim,
    itens: itens.map(x => ({ c: x.cliente_id, d: x.data, s: x.status, p: x.publicacao, m: x.id in midia ? midia[x.id] : !["rascunho", "em_ajuste"].includes(x.status) })) };
}
async function clienteInfo(id) {
  if (!/^[0-9a-f-]{36}$/i.test(String(id || ""))) throw Object.assign(new Error("Cliente inválido."), { code: 400 });
  const hoje = ymdBR(Date.now()), de90 = addDays(hoje, -90);
  const resumo = await pp("resumo_do_cliente", { cliente_id: id });
  let metricas = null; try { metricas = await pp("metricas_do_cliente", { cliente_id: id, de: `${de90}T00:00:00${TZ}`, ate: `${hoje}T23:59:59${TZ}` }); } catch (e) { metricas = { erro: e.message }; }
  const aj = (await pp("buscar_conteudos", { cliente_id: id, status: "em_ajuste", limite: 5 })).itens || [];
  const ajustes = await Promise.all(aj.slice(0, 3).map(async x => {
    let msgs = []; try { const c = await pp("ver_conversa_do_conteudo", { conteudo_id: x.id }); msgs = (c.itens || []).filter(m => m.tipo !== "solicitado_ajuste" && /coment/.test(m.tipo || "")).slice(0, 2); } catch (e) {}
    return { numero: x.numero, titulo: clean(x.titulo, 90), data: x.data, msgs: msgs.map(m => ({ autor: clean(m.autor, 40), cliente: m.autor_tipo === "cliente", texto: clean(m.texto, 280), em: m.em || null })) };
  }));
  const prox = (resumo.proximos || []).map(x => ({ numero: x.numero, titulo: clean(x.title || x.titulo, 90), etapa: x.content_status || x.status, data: x.scheduled_date || x.data }));
  return { geradoEm: new Date().toISOString(), resumo: { rascunho: resumo.rascunho || 0, em_aprovacao: resumo.em_aprovacao || 0, em_ajuste: resumo.em_ajuste || 0, aprovados: resumo.aprovados || 0, atrasados: resumo.atrasados || 0 }, proximos: prox, metricas: limparMetricas(metricas), ajustes, totalAjustes: aj.length };
}
function limparMetricas(m) {
  if (!m || m.erro) return m ? { erro: m.erro } : null;
  const num = v => typeof v === "number" ? v : null;
  const redes = (m.redes || m.por_rede || []).map(r => { const o = { rede: clean(r.rede || r.nome, 20) }; Object.entries(r).forEach(([k, v]) => { if (typeof v === "number") o[k] = v; }); return o; });
  const melhores = (m.melhores_posts || m.top_posts || m.melhores || []).slice(0, 5).map(x => { const o = { titulo: clean(x.legenda_inicio || x.titulo || x.legenda || "", 90), rede: clean(x.rede, 20), data: x.data || x.publicado_em || null, link: /^https:\/\//.test(x.link || x.permalink || "") ? (x.link || x.permalink) : null }; Object.entries(x).forEach(([k, v]) => { if (typeof v === "number") o[k] = v; }); return o; });
  return { redes, melhores, semHistorico: (m.redes_conectadas_sem_historico || []).map(x => clean(typeof x === "string" ? x : x.rede, 20)) };
}
async function fila(ppId) {
  if (!ppId) return { semLigacao: true, itens: [] };
  let itens = [], off = 0;
  for (let i = 0; i < 4 && off != null; i++) { const j = await pp("buscar_tarefas", { responsavel_id: ppId, somente_abertas: true, limite: 100, offset: off }); itens = itens.concat(j.itens || []); off = (j.itens || []).length ? j.proximo_offset : null; }
  return { geradoEm: new Date().toISOString(), itens: itens.map(t => ({ numero: t.numero, titulo: clean(t.titulo, 120), status: clean(t.status, 40), prazo: t.prazo || null, clientes: (t.clientes || []).map(c => clean(c, 60)), prioridade: clean(t.prioridade, 20) || null }))
    .sort((a, b) => String(a.prazo || "9999").localeCompare(String(b.prazo || "9999"))) };
}

/* Desempenho individual. O Pode Postar não informa quando a tarefa foi concluída; o sistema anota a primeira vez
   que vê cada tarefa concluída (doc pp/conclusoes). As que já estavam concluídas antes disso ficam sem data
   e não entram no cálculo de "no prazo". */
async function desempenho(mes) {
  const hoje = ymdBR(Date.now()), em7 = addDays(hoje, 7);
  let itens = [], off = 0;
  for (let i = 0; i < 15 && off != null; i++) { const j = await pp("buscar_tarefas", { somente_abertas: false, limite: 100, offset: off }); itens = itens.concat(j.itens || []); off = (j.itens || []).length ? j.proximo_offset : null; }
  const reg = (await db.getDoc("pp", "conclusoes")) || { inicio: new Date().toISOString(), t: {} }, primeira = !Object.keys(reg.t).length;
  let mudou = false;
  itens.forEach(t => { if (t.concluida && !reg.t[t.id]) { reg.t[t.id] = { em: primeira ? null : new Date().toISOString() }; mudou = true; } if (!t.concluida && reg.t[t.id]) { delete reg.t[t.id]; mudou = true; } });
  if (mudou) await db.setDocs([{ col: "pp", id: "conclusoes", data: reg }]);
  const noMes = d => d && String(d).slice(0, 7) === mes, ajuste = t => /^ajuste/i.test(t.titulo || "");
  const P = {}, pes = r => P[r.id] = P[r.id] || { id: r.id, nome: clean(r.nome, 60), abertas: 0, atrasadas: 0, prox7: 0, concluidasMes: 0, comData: 0, noPrazo: 0, ajustesMes: 0, tarefasMes: 0, listaAtrasadas: [] };
  itens.forEach(t => (t.responsaveis || []).forEach(r => {
    const p = pes(r), c = reg.t[t.id], dataC = c && c.em ? ymdBR(c.em) : null;
    if (noMes(t.prazo)) p.tarefasMes++;
    if (!t.concluida) {
      p.abertas++;
      if (t.prazo && t.prazo < hoje) { p.atrasadas++; p.listaAtrasadas.push({ numero: t.numero, titulo: clean(t.titulo, 100), prazo: t.prazo, clientes: (t.clientes || []).map(x => clean(x, 40)) }); }
      else if (t.prazo && t.prazo <= em7) p.prox7++;
    } else if (dataC ? noMes(dataC) : noMes(t.prazo)) {
      p.concluidasMes++;
      if (dataC && t.prazo) { p.comData++; if (dataC <= t.prazo) p.noPrazo++; }
    }
    if (ajuste(t) && noMes(t.prazo)) p.ajustesMes++;
  }));
  const pessoas = Object.values(P).map(p => ({ ...p, listaAtrasadas: p.listaAtrasadas.sort((a, b) => a.prazo.localeCompare(b.prazo)).slice(0, 5) })).sort((a, b) => b.atrasadas - a.atrasadas || b.abertas - a.abertas || a.nome.localeCompare(b.nome, "pt-BR"));
  return { geradoEm: new Date().toISOString(), mes, registroDesde: reg.inicio, totalTarefas: itens.length, semResponsavel: itens.filter(t => !(t.responsaveis || []).length && !t.concluida).length, pessoas };
}

async function montar() {
  const hoje = ymdBR(Date.now()), de = addDays(hoje, -7), ate = addDays(hoje, 30);
  let itens = [], off = 0;
  for (let i = 0; i < 12 && off != null; i++) {
    const j = await pp("buscar_conteudos", { de: `${de}T00:00:00${TZ}`, ate: `${ate}T23:59:59${TZ}`, limite: 100, offset: off });
    itens = itens.concat(j.itens || []);
    off = (j.itens || []).length ? j.proximo_offset : null;
  }
  const now = Date.now();
  const pub = x => x.publicacao === "publicado";
  const etapa = x => pub(x) ? "publicado" : (["rascunho", "em_aprovacao", "em_ajuste", "aprovado"].includes(x.status) ? x.status : "outro");
  const atrasado = x => !pub(x) && ["rascunho", "em_aprovacao", "em_ajuste"].includes(x.status) && new Date(x.data).getTime() < now;
  const item = x => ({ numero: x.numero, titulo: clean(x.titulo, 90) || "Sem título", cliente: clean(x.cliente, 60), etapa: etapa(x), formato: clean(x.formato, 20), data: x.data, atrasado: atrasado(x) });
  const doDia = itens.filter(x => x.data && ymdBR(x.data) === hoje).sort((a, b) => String(a.data).localeCompare(String(b.data)));
  const status = {}; itens.forEach(x => { const e = etapa(x); status[e] = (status[e] || 0) + 1; });
  const porCli = {};
  itens.forEach(x => { const k = clean(x.cliente, 60) || "Sem cliente"; const c = porCli[k] = porCli[k] || { cliente: k, total: 0, atrasados: 0 }; const e = etapa(x); c[e] = (c[e] || 0) + 1; c.total++; if (atrasado(x)) c.atrasados++; });
  // "Atividades recentes": o Pode Postar não tem um feed geral; mostramos o que foi publicado por último.
  const recentes = itens.filter(x => pub(x) && new Date(x.data).getTime() <= now).sort((a, b) => String(b.data).localeCompare(String(a.data))).slice(0, 8);
  return {
    geradoEm: new Date().toISOString(), periodo: { de, ate }, hoje,
    dia: { total: doDia.length, publicados: doDia.filter(pub).length, emAprovacao: doDia.filter(x => !pub(x) && x.status === "em_aprovacao").length, emAjuste: itens.filter(x => !pub(x) && x.status === "em_ajuste").length, atrasados: itens.filter(atrasado).length, itens: doDia.slice(0, 12).map(item) },
    recentes: recentes.map(item),
    // Alertas: falha na publicação, aprovação vencendo (data já passou ou é nos próximos 2 dias) e pedidos de ajuste do cliente.
    alertas: (() => {
      const lim = now + 2 * 86400e3, porData = (a, b) => String(a.data).localeCompare(String(b.data));
      const falhas = itens.filter(x => ["falha", "revisao_manual"].includes(x.publicacao)).sort(porData);
      const aprovacao = itens.filter(x => !pub(x) && x.status === "em_aprovacao" && x.data && new Date(x.data).getTime() <= lim).sort(porData);
      const ajustes = itens.filter(x => !pub(x) && x.status === "em_ajuste").sort(porData);
      const lst = l => ({ total: l.length, itens: l.slice(0, 6).map(item) });
      return { falhas: lst(falhas), aprovacao: lst(aprovacao), ajustes: lst(ajustes) };
    })(),
    status, total: itens.length,
    clientes: Object.values(porCli).sort((a, b) => b.atrasados - a.atrasados || b.total - a.total || a.cliente.localeCompare(b.cliente, "pt-BR"))
  };
}

module.exports = async (req, res) => {
  res.setHeader("Cache-Control", "private, no-store");
  if (req.method !== "GET") return res.status(405).json({ error: "Método não permitido." });
  if (!db.ready()) return res.status(500).json({ error: "Sistema não configurado." });
  try {
    const token = String(req.headers.authorization || "").replace(/^Bearer\s+/i, "");
    const ur = token ? await fetch(`${db.URL_}/auth/v1/user`, { headers: { apikey: db.KEY, Authorization: `Bearer ${token}` } }) : null;
    if (!ur || !ur.ok) return res.status(401).json({ error: "Entre de novo no sistema." });
    const me = low((await ur.json()).email);
    const pessoas = await db.listCol("pessoas");
    const admins = (await db.q(`admins?email=eq.${encodeURIComponent(me)}&select=email`)) || [];
    const minha = pessoas.find(p => low(p.data.email) === me && !p.data.excluido);
    if (!admins.length && !minha) return res.status(403).json({ error: "Só a equipe da Alra vê os dados do Pode Postar." });
    const tipo = String(req.query.tipo || "dash");
    if (tipo === "entregas") return res.status(200).json(await memo("entregas", 10 * 60000, entregas));
    if (tipo === "cliente") return res.status(200).json(await memo("cliente:" + req.query.id, 10 * 60000, () => clienteInfo(req.query.id)));
    if (tipo === "desempenho") { const mes = /^\d{4}-(0[1-9]|1[0-2])$/.test(String(req.query.mes || "")) ? req.query.mes : ymdBR(Date.now()).slice(0, 7); return res.status(200).json(await memo("desempenho:" + mes, 10 * 60000, () => desempenho(mes))); }
    if (tipo === "fila") { const id = minha && minha.data.ppId; return res.status(200).json(await memo("fila:" + (id || me), 3 * 60000, () => fila(id))); }
    if (!cache || Date.now() - cache.em > CACHE_MS || req.query.novo === "1" && Date.now() - cache.em > 60000) cache = { em: Date.now(), dados: await montar() };
    return res.status(200).json(cache.dados);
  } catch (e) {
    return res.status(e.code || 500).json({ error: e.message || "Não foi possível ler o Pode Postar." });
  }
};
