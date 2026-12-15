// Planilhas de pauta no Google Drive: diz, por cliente, se a planilha do mês está preenchida.
// Lê as planilhas "Pauta <Mês> <Ano> - <Cliente>.xlsx" que ficam em CLIENTE/PLANEJAMENTO/2027/<NN - Mês>/.
// Acesso ao Drive por uma conta de serviço do Google (só leitura), em GOOGLE_SERVICE_ACCOUNT (o JSON inteiro da chave).
// A pasta "CLIENTES ALRA ✨" precisa estar compartilhada com o e-mail da conta de serviço (Leitor).
// Uso: GET /api/planilhas?mes=2027-01 (com o login da equipe).
const crypto = require("crypto");
const zlib = require("zlib");
const db = require("./_supa");

const MESES = ["Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho", "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro"];
const XLSX = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
const GSHEET = "application/vnd.google-apps.spreadsheet";
const caches = {}, pastas = {};
const low = s => String(s || "").trim().toLowerCase();

/* ---------- Google: token da conta de serviço ---------- */
let tok = null;
async function token() {
  if (tok && Date.now() < tok.ate) return tok.v;
  const raw = db.pick("GOOGLE_SERVICE_ACCOUNT");
  if (!raw) throw Object.assign(new Error("A leitura das planilhas no Drive ainda não está ligada (falta GOOGLE_SERVICE_ACCOUNT na Vercel)."), { code: 503 });
  let sa; try { sa = JSON.parse(raw); } catch (e) { throw Object.assign(new Error("GOOGLE_SERVICE_ACCOUNT não é um JSON válido."), { code: 503 }); }
  const b64 = o => Buffer.from(typeof o === "string" ? o : JSON.stringify(o)).toString("base64url");
  const now = Math.floor(Date.now() / 1000);
  const body = `${b64({ alg: "RS256", typ: "JWT" })}.${b64({ iss: sa.client_email, scope: "https://www.googleapis.com/auth/drive.readonly", aud: "https://oauth2.googleapis.com/token", iat: now, exp: now + 3600 })}`;
  const sig = crypto.createSign("RSA-SHA256").update(body).sign(sa.private_key, "base64url");
  const r = await fetch("https://oauth2.googleapis.com/token", { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion: `${body}.${sig}` }) });
  const j = await r.json();
  if (!r.ok) throw new Error("Google recusou a conta de serviço: " + (j.error_description || j.error || r.status));
  tok = { v: j.access_token, ate: Date.now() + (j.expires_in - 120) * 1000 };
  return tok.v;
}
async function drive(path, bin) {
  const r = await fetch("https://www.googleapis.com/drive/v3/" + path, { headers: { Authorization: "Bearer " + await token() } });
  if (!r.ok) throw new Error(`Drive respondeu ${r.status}: ${(await r.text()).slice(0, 200)}`);
  return bin ? Buffer.from(await r.arrayBuffer()) : r.json();
}
async function pasta(id) {
  if (!pastas[id]) pastas[id] = drive(`files/${id}?fields=id,name,parents&supportsAllDrives=true`).catch(() => ({ id, name: "", parents: [] }));
  return pastas[id];
}

/* ---------- Leitor mínimo de .xlsx (zip + XML), sem dependências ---------- */
function unzip(buf) {
  let e = buf.length - 22; while (e >= 0 && buf.readUInt32LE(e) !== 0x06054b50) e--;
  if (e < 0) throw new Error("arquivo .xlsx inválido");
  const n = buf.readUInt16LE(e + 10); let p = buf.readUInt32LE(e + 16); const out = {};
  for (let i = 0; i < n; i++) {
    const met = buf.readUInt16LE(p + 10), csz = buf.readUInt32LE(p + 20), nl = buf.readUInt16LE(p + 28), xl = buf.readUInt16LE(p + 30), cl = buf.readUInt16LE(p + 32), off = buf.readUInt32LE(p + 42);
    const name = buf.slice(p + 46, p + 46 + nl).toString("utf8");
    const ini = off + 30 + buf.readUInt16LE(off + 26) + buf.readUInt16LE(off + 28), dat = buf.slice(ini, ini + csz);
    out[name] = () => (met === 8 ? zlib.inflateRawSync(dat) : dat).toString("utf8");
    p += 46 + nl + xl + cl;
  }
  return out;
}
const ent = s => s.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(+d)).replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16))).replace(/&amp;/g, "&");
const textos = xml => [...xml.matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)].map(m => ent(m[1])).join("");
function linhasDaAba(buf, nomeAba) {
  const z = unzip(buf), wb = z["xl/workbook.xml"](), rels = z["xl/_rels/workbook.xml.rels"]();
  const abas = [...wb.matchAll(/<sheet\b[^>]*>/g)].map(m => ({ nome: ent((m[0].match(/name="([^"]*)"/) || [])[1] || ""), rid: (m[0].match(/r:id="([^"]*)"/) || [])[1] }));
  const aba = abas.find(a => low(a.nome) === low(nomeAba)) || abas[0];
  const alvo = ((rels.match(new RegExp(`<Relationship[^>]*Id="${aba.rid}"[^>]*>`)) || [""])[0].match(/Target="([^"]*)"/) || [])[1] || "worksheets/sheet1.xml";
  const caminho = alvo.startsWith("/") ? alvo.slice(1) : "xl/" + alvo.replace(/^\.\//, "");
  const ss = z["xl/sharedStrings.xml"] ? [...z["xl/sharedStrings.xml"]().matchAll(/<si>([\s\S]*?)<\/si>/g)].map(m => textos(m[1])) : [];
  const sheet = z[caminho]();
  return [...sheet.matchAll(/<row\b[^>]*>([\s\S]*?)<\/row>/g)].map(r => {
    const lin = [];
    for (const c of r[1].matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const ref = (c[1].match(/r="([A-Z]+)\d+"/) || [])[1] || ""; const col = [...ref].reduce((a, ch) => a * 26 + ch.charCodeAt(0) - 64, 0) - 1;
      const t = (c[1].match(/t="([^"]*)"/) || [])[1], inner = c[2] || "", v = (inner.match(/<v>([\s\S]*?)<\/v>/) || [])[1];
      lin[col < 0 ? lin.length : col] = t === "s" ? (ss[+v] || "") : t === "inlineStr" ? textos(inner) : v != null ? ent(v) : "";
    }
    return lin.map(x => String(x == null ? "" : x).trim());
  });
}
// Um post conta como preenchido quando tem Conteúdo ou Legenda, ou quando o Tema deixou de ser o texto do modelo ("Feed · Sex 01/01").
const MODELO = /^[\p{L} ]+ · \p{L}{3} \d{2}\/\d{2}$/u;
function contar(linhas) {
  const h = linhas.findIndex(l => l.some(x => low(x) === "tema")); if (h < 0) return { total: 0, preenchidas: 0 };
  const cab = linhas[h].map(low), ci = n => cab.indexOf(n);
  const iT = ci("tema"), iC = ci("conteúdo") >= 0 ? ci("conteúdo") : ci("conteudo"), iL = ci("legenda"), iD = ci("data");
  let total = 0, preenchidas = 0;
  for (const l of linhas.slice(h + 1)) {
    const tema = l[iT] || "", cont = iC >= 0 ? l[iC] || "" : "", leg = iL >= 0 ? l[iL] || "" : "", data = iD >= 0 ? l[iD] || "" : "";
    if (!tema && !cont && !leg && !data) continue;
    total++;
    if (cont || leg || (tema && !MODELO.test(tema))) preenchidas++;
  }
  return { total, preenchidas };
}

/* ---------- Por cliente ---------- */
async function montar(mes) {
  const [ano, m] = mes.split("-").map(Number), nomeMes = MESES[m - 1];
  const clientes = (await db.listCol("clientes")).filter(c => !c.data.excluido && c.data.drivePlan);
  const porPasta = {}; clientes.forEach(c => { const id = (c.data.drivePlan.match(/folders\/([\w-]+)/) || [])[1]; if (id) porPasta[id] = c; });
  // Busca todas as planilhas do mês que a conta de serviço enxerga (paginado).
  let arqs = [], page = "";
  do {
    const q = encodeURIComponent(`name contains 'Pauta ${nomeMes} ${ano}' and (mimeType='${XLSX}' or mimeType='${GSHEET}') and trashed=false`);
    const j = await drive(`files?q=${q}&fields=nextPageToken,files(id,name,mimeType,parents,modifiedTime,webViewLink)&pageSize=200&supportsAllDrives=true&includeItemsFromAllDrives=true&corpora=allDrives${page ? "&pageToken=" + page : ""}`)
      .catch(() => drive(`files?q=${q}&fields=nextPageToken,files(id,name,mimeType,parents,modifiedTime,webViewLink)&pageSize=200${page ? "&pageToken=" + page : ""}`));
    arqs = arqs.concat(j.files || []); page = j.nextPageToken || "";
  } while (page);
  // Liga cada arquivo ao cliente pela pasta 2027 (pai ou avô do arquivo) e ignora "Já usado".
  const res = {};
  await Promise.all(arqs.map(async a => {
    const pai = await pasta((a.parents || [])[0] || ""); if (/j[aá] usado/i.test(pai.name || "")) return;
    let c = porPasta[pai.id]; if (!c) { const avo = await pasta((pai.parents || [])[0] || ""); if (/j[aá] usado/i.test(avo.name || "")) return; c = porPasta[avo.id]; }
    if (!c) return;
    let cont = { total: 0, preenchidas: 0 }, erro = null;
    try {
      const buf = a.mimeType === GSHEET ? await drive(`files/${a.id}/export?mimeType=${encodeURIComponent(XLSX)}`, true) : await drive(`files/${a.id}?alt=media&supportsAllDrives=true`, true);
      cont = contar(linhasDaAba(buf, "Conteúdos"));
    } catch (e) { erro = e.message; }
    (res[c.id] = res[c.id] || []).push({ nome: a.name, link: a.webViewLink || `https://drive.google.com/file/d/${a.id}/view`, modificado: a.modifiedTime, quinzena: /quinzena/i.test(a.name), ...cont, erro });
  }));
  // Por cliente: usa a planilha do mês inteiro; se só houver as de quinzena, soma as quinzenas.
  const out = {};
  clientes.forEach(c => {
    const l = res[c.id] || [], inteira = l.filter(x => !x.quinzena), usar = inteira.length ? [inteira.sort((a, b) => b.preenchidas - a.preenchidas)[0]] : l;
    const total = usar.reduce((s, x) => s + x.total, 0), preenchidas = usar.reduce((s, x) => s + x.preenchidas, 0);
    out[c.id] = { status: !l.length ? "sem_planilha" : total && preenchidas >= total ? "preenchida" : preenchidas ? "parcial" : "vazia", total, preenchidas, arquivos: l.map(({ quinzena, ...x }) => x) };
  });
  return { mes, geradoEm: new Date().toISOString(), clientes: out };
}

module.exports = async (req, res) => {
  res.setHeader("Cache-Control", "private, no-store");
  if (req.method !== "GET") return res.status(405).json({ error: "Método não permitido." });
  if (!db.ready()) return res.status(500).json({ error: "Sistema não configurado." });
  try {
    const t = String(req.headers.authorization || "").replace(/^Bearer\s+/i, "");
    const ur = t ? await fetch(`${db.URL_}/auth/v1/user`, { headers: { apikey: db.KEY, Authorization: `Bearer ${t}` } }) : null;
    if (!ur || !ur.ok) return res.status(401).json({ error: "Entre de novo no sistema." });
    const me = low((await ur.json()).email);
    const admins = (await db.q(`admins?email=eq.${encodeURIComponent(me)}&select=email`)) || [];
    if (!admins.length && !(await db.listCol("pessoas")).some(p => low(p.data.email) === me && !p.data.excluido)) return res.status(403).json({ error: "Só a equipe da Alra vê as planilhas." });
    const mes = /^\d{4}-(0[1-9]|1[0-2])$/.test(String(req.query.mes || "")) ? req.query.mes : new Date(Date.now() - 3 * 3600e3).toISOString().slice(0, 7);
    const c = caches[mes];
    if (!c || Date.now() - c.em > 10 * 60000 || (req.query.novo === "1" && Date.now() - c.em > 60000)) caches[mes] = { em: Date.now(), dados: await montar(mes) };
    return res.status(200).json(caches[mes].dados);
  } catch (e) {
    return res.status(e.code || 500).json({ error: e.message || "Não foi possível ler as planilhas." });
  }
};

