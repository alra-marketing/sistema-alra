// Dashboard do Pode Postar no Início (resumo do dia, atividades recentes e status dos conteúdos).
// Lê o Pode Postar pelo servidor MCP dele, com a chave em PODEPOSTAR_TOKEN (variável de ambiente na Vercel).
// A chave nunca vai ao navegador. Só membros da equipe logados recebem os dados.
const db = require("./_supa");
const PP_URL = "https://api.podepostarapp.com/functions/v1/mcp-podepostar";
const TZ = "-03:00"; // horário de Brasília (sem horário de verão)
const CACHE_MS = 5 * 60 * 1000; // o Pode Postar limita ~40 chamadas por minuto
let cache = null;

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
    if (!admins.length && !pessoas.some(p => low(p.data.email) === me && !p.data.excluido)) return res.status(403).json({ error: "Só a equipe da Alra vê o dashboard do Pode Postar." });
    if (!cache || Date.now() - cache.em > CACHE_MS || req.query.novo === "1" && Date.now() - cache.em > 60000) cache = { em: Date.now(), dados: await montar() };
    return res.status(200).json(cache.dados);
  } catch (e) {
    return res.status(e.code || 500).json({ error: e.message || "Não foi possível ler o Pode Postar." });
  }
};
