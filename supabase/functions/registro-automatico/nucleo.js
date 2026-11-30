new Intl.NumberFormat("pt-BR", {
	style: "currency",
	currency: "BRL"
});
new Intl.NumberFormat("pt-BR", {
	minimumFractionDigits: 2,
	maximumFractionDigits: 2
});
new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 0 });
new Intl.NumberFormat("pt-BR", {
	notation: "compact",
	maximumFractionDigits: 1
});
const pad = (n) => String(n).padStart(2, "0");
const ymd = (y, m, d) => `${y}-${pad(m + 1)}-${pad(d)}`;
const parts = (s) => {
	const [y, m, d] = s.slice(0, 10).split("-").map(Number);
	return {
		y,
		m: m - 1,
		d
	};
};
const daysIn = (y, m) => new Date(y, m + 1, 0).getDate();
const diffDays = (a, b) => {
	const x = parts(a), z = parts(b);
	return Math.round((Date.UTC(z.y, z.m, z.d) - Date.UTC(x.y, x.m, x.d)) / 864e5);
};
/** Normaliza texto: minúsculas, sem acentos, sem pontuação. */
const norm = (s) => String(s ?? "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9&$ ]+/g, " ").replace(/\s+/g, " ").trim();
/** "1.234,56" → 1234.56 · "12,5" → 12.5 · "R$ 30" → 30 · "1,234.56" → 1234.56 */
function parseMoney(input) {
	if (typeof input === "number") return input;
	let s = String(input ?? "").replace(/R\$|\s| /gi, "");
	if (!s) return NaN;
	let neg = false;
	if (/^\(.*\)$/.test(s)) {
		neg = true;
		s = s.slice(1, -1);
	}
	const lc = s.lastIndexOf(","), ld = s.lastIndexOf(".");
	if (lc > -1 && ld > -1) s = lc > ld ? s.replace(/\./g, "").replace(",", ".") : s.replace(/,/g, "");
	else if (lc > -1) s = s.split(",").length > 2 ? s.replace(/,/g, "") : s.replace(",", ".");
	else if (ld > -1 && (s.split(".").length > 2 || /^[-+]?\d{1,3}\.\d{3}$/.test(s))) s = s.replace(/\./g, "");
	if (!/^[-+]?(\d+\.?\d*|\.\d+)$/.test(s)) return NaN;
	const v = parseFloat(s);
	return neg ? -v : v;
}
// src/lib/notify-parser.ts
/** Bancos que o app complementar pode monitorar (pacote Android → nome). Formatos ainda NÃO validados com notificações reais. */
const BANKS = [
	{
		id: "nubank",
		name: "Nubank",
		packages: ["com.nu.production"],
		words: ["nubank", "nu "]
	},
	{
		id: "inter",
		name: "Inter",
		packages: ["br.com.intermedium"],
		words: ["inter"]
	},
	{
		id: "itau",
		name: "Itaú",
		packages: ["com.itau", "com.itau.iti"],
		words: ["itau", "iti"]
	},
	{
		id: "bb",
		name: "Banco do Brasil",
		packages: ["br.com.bb.android"],
		words: ["banco do brasil", "bb "]
	},
	{
		id: "bradesco",
		name: "Bradesco",
		packages: ["com.bradesco"],
		words: ["bradesco"]
	},
	{
		id: "santander",
		name: "Santander",
		packages: ["com.santander.app"],
		words: ["santander"]
	},
	{
		id: "caixa",
		name: "Caixa",
		packages: ["br.com.gabba.Caixa", "br.gov.caixa.tem"],
		words: ["caixa"]
	},
	{
		id: "picpay",
		name: "PicPay",
		packages: ["com.picpay"],
		words: ["picpay"]
	},
	{
		id: "mercadopago",
		name: "Mercado Pago",
		packages: ["com.mercadopago.wallet"],
		words: ["mercado pago"]
	},
	{
		id: "c6",
		name: "C6 Bank",
		packages: ["com.c6bank.app"],
		words: ["c6"]
	}
];
function bankFrom(pkgOrName, text = "") {
	if (pkgOrName) {
		const b = BANKS.find((x) => x.packages.includes(pkgOrName) || norm(x.name) === norm(pkgOrName) || x.id === pkgOrName);
		if (b) return b.name;
	}
	const t = ` ${norm(text)} `;
	return BANKS.find((x) => x.words.some((w) => t.includes(` ${w.trim()} `)))?.name ?? null;
}
const SENSITIVE = /(c[oó]digo|token|senha|\botp\b|verifica[cç][aã]o|autentica[cç][aã]o|chave de acesso|\blogin\b|nova mensagem|mensagem de)/i;
const DECLINED = /(recusad|negad|n[aã]o aprovad|n[aã]o autorizad|cancelad|bloquead|falhou|n[aã]o foi conclu|n[aã]o realizad|sem saldo|saldo insuficiente)/i;
const SCHEDULED = /(agendad|programad|ser[aá] (pag|debitad|realizad)|vence (hoje|amanh)|vencimento|lembrete|fatura (fecha|vence|dispon))/i;
const PENDING = /(em an[aá]lise|aguardando|pendente|em processamento|processando|pr[eé]-autoriza)/i;
const MONEY = /R\$\s?-?\s?(\d{1,3}(?:\.\d{3})*,\d{2}|\d+,\d{2}|\d+(?:\.\d{2})?)/i;
const clean = (s) => s.replace(/[*_]+/g, " ").replace(/\s+/g, " ").trim().replace(/[.,;:!]+$/, "").slice(0, 80);
function counterpartOf(text, kind) {
	const pats = kind === "compra_cartao" || kind === "compra_debito" ? [/\b(?:em|no|na|com)\s+([A-Z0-9][^,.\n]{1,60}?)(?:\s+(?:no valor|foi|em \d|às|as \d|para o cart|com o cart|no cart)|[,.\n]|$)/] : kind === "pix_recebido" || kind === "transferencia_recebida" || kind === "deposito" || kind === "estorno" ? [/\b(?:de|do|da)\s+([A-ZÀ-Úa-zà-ú][^,.\n]{1,60}?)(?:\s+(?:no valor|foi|em \d|às|as \d|na sua|para sua)|[,.\n]|$)/] : [/\bpara\s+([A-ZÀ-Úa-zà-ú0-9][^,.\n]{1,60}?)(?:\s+(?:no valor|foi|em \d|às|as \d|com sucesso)|[,.\n]|$)/];
	for (const re of pats) {
		const m = text.match(re);
		if (m && !/^(r\$|\d)/i.test(m[1].trim())) return clean(m[1]);
	}
	return null;
}
function parseNotification(text, bankHint) {
	const raw = String(text ?? "").slice(0, 600);
	const t = norm(raw);
	const base = {
		ok: false,
		bank: bankFrom(bankHint, raw),
		amount: null,
		direction: null,
		kind: null,
		method: null,
		counterpart: null,
		installments: null,
		status: "confirmada"
	};
	if (!raw.trim()) return {
		...base,
		ignored: "vazia"
	};
	if (SENSITIVE.test(raw)) return {
		...base,
		ignored: "sensível (código, senha ou mensagem): descartada sem guardar"
	};
	const m = raw.match(MONEY);
	const amount = m ? parseMoney(m[1]) : null;
	if (!amount || !(amount > 0)) return {
		...base,
		ignored: "sem valor em reais"
	};
	let kind = null;
	if (/(estorno|estornad|reembols|devolu[cç][aã]o|devolvid|cr[eé]dito de compra cancelada)/.test(t)) kind = "estorno";
	else if (/pix/.test(t) && /(recebeu|recebido|recebida|caiu|chegou|entrou)/.test(t)) kind = "pix_recebido";
	else if (/pix/.test(t) && /(enviou|enviado|fez um pix|pix feito|pix realizado|transferiu|pagou|pix de .* para|pagamento via pix)/.test(t)) kind = "pix_enviado";
	else if (/(transferencia|ted|doc)/.test(t) && /(recebeu|recebida|recebido|caiu|entrou)/.test(t)) kind = "transferencia_recebida";
	else if (/(transferencia|ted|doc)/.test(t) && /(enviou|enviada|realizada|feita|transferiu)/.test(t)) kind = "transferencia_enviada";
	else if (/(deposito|depositado|salario|credito em conta|credito recebido|voce recebeu)/.test(t)) kind = "deposito";
	else if (/(compra|aprovad)/.test(t) && /debito/.test(t)) kind = "compra_debito";
	else if (/(compra|aprovad|cartao|credito)/.test(t)) kind = "compra_cartao";
	else if (/(pagamento|pagou|boleto|conta paga|debito automatico)/.test(t)) kind = "pagamento";
	if (!kind) return {
		...base,
		amount,
		ignored: "não parece uma movimentação"
	};
	const status = DECLINED.test(raw) ? "recusada" : SCHEDULED.test(raw) ? "agendada" : PENDING.test(raw) ? "pendente" : "confirmada";
	const direction = kind === "pix_recebido" || kind === "transferencia_recebida" || kind === "deposito" || kind === "estorno" ? "entrada" : "saida";
	const method = kind.startsWith("pix") ? "pix" : kind === "compra_cartao" ? "credito" : kind === "compra_debito" ? "debito" : kind.startsWith("transferencia") ? "transferencia" : /boleto/.test(t) ? "boleto" : kind === "deposito" ? "transferencia" : "outro";
	const inst = raw.match(/(?:em|parcelad[oa] em)\s+(\d{1,2})\s?(?:x|vezes|parcelas)/i);
	const installments = inst ? Math.min(48, Math.max(1, +inst[1])) : null;
	const out = {
		...base,
		amount,
		direction,
		kind,
		method,
		counterpart: counterpartOf(raw, kind),
		installments,
		status
	};
	if (status === "recusada") return {
		...out,
		ignored: "compra recusada: não conta como gasto"
	};
	if (status === "agendada") return {
		...out,
		ignored: "agendamento ou lembrete: só conta quando for pago"
	};
	if (status === "pendente") return {
		...out,
		ignored: "ainda pendente/em análise"
	};
	return {
		...out,
		ok: true
	};
}
/** Descrição que vai para o extrato. */
function describe(p) {
	const who = p.counterpart ? ` ${p.counterpart}` : "";
	switch (p.kind) {
		case "pix_enviado": return `Pix enviado${who ? ` para${who}` : ""}`;
		case "pix_recebido": return `Pix recebido${who ? ` de${who}` : ""}`;
		case "transferencia_enviada": return `Transferência enviada${who ? ` para${who}` : ""}`;
		case "transferencia_recebida": return `Transferência recebida${who ? ` de${who}` : ""}`;
		case "deposito": return `Depósito${who ? ` de${who}` : ""}`;
		case "estorno": return `Estorno${who ? ` de${who}` : ""}`;
		case "compra_cartao":
		case "compra_debito": return p.counterpart ?? "Compra no cartão";
		default: return p.counterpart ? `Pagamento${who}` : "Pagamento";
	}
}
/** Chave estável para não registrar a mesma notificação duas vezes (mesmo banco, valor, sentido, destinatário e minuto). */
function fingerprintKey(p, occurredAt) {
	return [
		norm(p.bank ?? ""),
		p.direction ?? "",
		(p.amount ?? 0).toFixed(2),
		norm(p.counterpart ?? ""),
		occurredAt.slice(0, 16)
	].join("|");
}
// src/lib/reconcile.ts
const STOP = /* @__PURE__ */ new Set([
	"de",
	"da",
	"do",
	"das",
	"dos",
	"para",
	"em",
	"no",
	"na",
	"com",
	"pix",
	"enviado",
	"recebido",
	"compra",
	"pagamento",
	"transferencia",
	"pag",
	"pgto",
	"ltda",
	"sa",
	"me"
]);
const words = (s) => norm(s).replace(/\d+/g, " ").split(" ").filter((w) => w.length > 2 && !STOP.has(w));
/** Semelhança entre descrições (0 a 1), tolerante a "IFOOD *RESTAURANTE" × "iFood". */
function similarity(a, b) {
	const A = words(a), B = words(b);
	if (!A.length || !B.length) return 0;
	const setB = new Set(B);
	return A.filter((w) => setB.has(w) || B.some((x) => x.startsWith(w) || w.startsWith(x))).length / Math.min(A.length, B.length);
}
/**
* Procura uma movimentação já registrada que seja a mesma da candidata:
* mesmo tipo e valor, até 1 dia de diferença (3 para extrato), mesma conta/cartão quando os dois sabem,
* e descrição parecida OU origem diferente (ex.: você anotou "mercado" e o extrato diz "SUPERMERCADO X").
*/
function findMatch(c, txs, days = 1) {
	if (c.external_id) {
		const same = txs.find((x) => x.external_id && x.external_id === c.external_id);
		if (same) return same;
	}
	let best = null;
	for (const x of txs) {
		if (x.type !== c.type || Math.abs(x.amount - c.amount) > .009) continue;
		const dd = Math.abs(diffDays(x.date, c.date));
		if (dd > days) continue;
		if (c.account_id && x.account_id && c.account_id !== x.account_id) continue;
		if (c.card_id && x.card_id && c.card_id !== x.card_id) continue;
		if (c.card_id && x.account_id && !x.card_id || c.account_id && x.card_id && !c.card_id) continue;
		if (x.installment_total && x.installment_no !== 1) continue;
		if (c.source === "importacao" && (x.confirmed_by === "extrato" || x.source === "importacao")) continue;
		const sim = similarity(c.description, x.description);
		const score = sim * 2 + (dd === 0 ? 1 : 0) + (c.account_id && x.account_id === c.account_id ? .5 : 0);
		if (sim < .5 && (dd > 0 || c.source && (x.source ?? "manual") === c.source)) continue;
		if (!best || score > best.score) best = {
			tx: x,
			score
		};
	}
	return best?.tx ?? null;
}
// src/lib/categorize.ts
const KEYWORDS = [
	["Assinaturas", "netflix|spotify|prime video|amazon prime|disney|hbo|hbo max|globoplay|youtube premium|deezer|apple music|icloud|google one|chatgpt|claude|paramount|crunchyroll|game pass|psn plus|assinatura"],
	["Compras › Eletrônicos", "notebook|celular|iphone|samsung|tv|televisao|fone|tablet|ipad|monitor|computador|playstation|console"],
	["Compras › Roupas", "roupa|roupas|tenis|sapato|camiseta|calca|vestido|renner|riachuelo|c&a|zara|shein"],
	["Presentes › Natal", "presente de natal|presentes de natal|amigo secreto|amigo oculto"],
	["Presentes › Aniversários", "presente de aniversario|aniversario|niver"],
	["Presentes › Datas comemorativas", "dia das maes|dia dos pais|dia das criancas|dia dos namorados|pascoa|ovo de pascoa"],
	["Presentes", "presente|presentes|lembrancinha|afilhado|afilhada"],
	["Compras", "mercado livre|mercadolivre|amazon|shopee|aliexpress|magalu|magazine luiza|americanas|casas bahia|loja"],
	["Alimentação › Delivery", "ifood|rappi|uber eats|ze delivery|delivery|aiqfome"],
	["Alimentação › Café e lanches", "cafe|cafeteria|starbucks|lanche|lanchonete|padaria|pastel|sorvete|acai|doceria"],
	["Alimentação › Restaurantes", "restaurante|almoco|jantar|pizza|pizzaria|hamburguer|burger|mcdonalds|burger king|subway|sushi|churrasco|bar e restaurante|outback|madero"],
	["Transporte › Aplicativos", "uber|99|99pop|cabify|taxi|indriver"],
	["Transporte › Combustível", "combustivel|gasolina|etanol|alcool|diesel|posto|shell|ipiranga|petrobras|br mania"],
	["Transporte › Transporte público", "onibus|metro|trem|bilhete|bilhete unico|brt"],
	["Transporte › Manutenção do carro", "oficina|mecanico|pneu|revisao|lava rapido|lavagem|ipva|licenciamento|seguro do carro|estacionamento|pedagio|sem parar|conectcar|veloe"],
	["Mercado", "mercado|supermercado|carrefour|atacadao|assai|pao de acucar|extra|hortifruti|feira|sacolao|acougue|sams club|makro|zaffari|guanabara|compras do mes"],
	["Contas da casa › Luz", "luz|energia|enel|cemig|copel|celpe|coelba|cpfl|equatorial|light"],
	["Contas da casa › Água", "agua|sabesp|copasa|sanepar|cedae|embasa|saneago"],
	["Contas da casa › Internet", "internet|wifi|fibra|banda larga"],
	["Contas da casa › Gás", "gas|ultragaz|liquigas|comgas"],
	["Contas da casa › Celular", "vivo|claro|tim|oi|plano de celular|conta de celular|recarga"],
	["Moradia › Aluguel", "aluguel"],
	["Moradia › Condomínio", "condominio"],
	["Moradia › Manutenção", "reforma|diarista|faxina|faxineira|eletricista|encanador"],
	["Saúde › Farmácia", "farmacia|drogaria|drogasil|droga raia|raia|pague menos|panvel|remedio|remedios"],
	["Saúde › Academia", "academia|smart fit|smartfit|bluefit|crossfit|pilates"],
	["Saúde › Plano de saúde", "plano de saude|unimed|hapvida|amil|sulamerica|bradesco saude"],
	["Saúde › Consultas", "medico|consulta|exame|exames|dentista|psicologo|terapia|hospital|otica"],
	["Educação › Cursos", "curso|udemy|alura|coursera|ingles|idiomas"],
	["Educação › Livros", "livro|livros|livraria|kindle"],
	["Educação › Mensalidade", "escola|faculdade|mensalidade escolar|material escolar"],
	["Lazer › Viagens", "viagem|hotel|pousada|airbnb|passagem|passagens|booking|latam|decolar"],
	["Lazer › Passeios", "cinema|show|ingresso|teatro|parque|praia|clube|balada|festa|bar"],
	["Lazer › Jogos", "steam|jogo|nintendo|xbox"],
	["Cuidados pessoais", "salao|cabelo|barbearia|barbeiro|manicure|cosmetico|perfume|boticario|natura|sephora"],
	["Impostos e taxas", "imposto|iptu|irpf|darf|taxa|tarifa|anuidade|multa|juros"],
	["Investimentos", "aporte|investimento|tesouro|cdb|acoes|fii|corretora|previdencia"],
	["Salário", "salario|holerite|folha de pagamento|pagamento salario|adiantamento salarial|13o|decimo terceiro|ferias"],
	["Renda extra › Freelance", "freela|freelance|job|projeto"],
	["Renda extra › Vendas", "venda|vendi|vendas"],
	["Rendimentos", "rendimento|rendimentos|dividendos|juros recebidos|cashback"],
	["Reembolsos", "reembolso|estorno|restituicao|devolucao"],
	["Presentes › Natal", "natal"]
];
const escRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const RX = KEYWORDS.map(([path, words]) => [path, new RegExp(` (${words.split("|").map(escRe).join("|")}) `)]);
/** Regras criadas por você: padrão "*termo*" = a descrição contém o termo. */
const isContainsRule = (p) => p.length > 2 && p.startsWith("*") && p.endsWith("*");
const containsTerm = (p) => norm(p.slice(1, -1));
/** Chave usada para aprender: as duas primeiras palavras, sem números. */
const ruleKey = (desc) => norm(desc).replace(/\d+/g, " ").replace(/\s+/g, " ").trim().split(" ").slice(0, 2).join(" ");
function findByPath(cats, path, type) {
	const [p, s] = path.split(" › ");
	const parent = cats.find((c) => !c.parent_id && norm(c.name) === norm(p));
	if (!parent) return null;
	if (type === "receita" !== (parent.kind === "receita")) return null;
	if (s) {
		const sub = cats.find((c) => c.parent_id === parent.id && norm(c.name) === norm(s));
		if (sub) return sub;
	}
	return parent;
}
function suggestCategory(desc, type, data) {
	if (type === "transferencia" || type === "pagamento_fatura") return null;
	const k = norm(desc).replace(/\(\d+\/\d+\)/g, " ").trim();
	if (!k) return null;
	const byId = new Map(data.categories.map((c) => [c.id, c]));
	const fits = (id) => {
		const c = byId.get(id);
		if (!c) return false;
		const root = c.parent_id ? byId.get(c.parent_id) : c;
		return type === "receita" === (root?.kind === "receita");
	};
	const contains = data.rules.filter((r) => isContainsRule(r.pattern) && fits(r.category_id) && ` ${k} `.includes(` ${containsTerm(r.pattern)} `)).sort((a, b) => containsTerm(b.pattern).length - containsTerm(a.pattern).length)[0];
	if (contains) return contains.category_id;
	const key = ruleKey(desc);
	const rule = data.rules.filter((r) => r.pattern === key && fits(r.category_id)).sort((a, b) => b.hits - a.hits)[0];
	if (rule) return rule.category_id;
	for (let i = data.transactions.length - 1; i >= 0; i--) {
		const x = data.transactions[i];
		if (x.type === type && x.category_id && fits(x.category_id) && norm(x.description) === k) return x.category_id;
	}
	const words = ` ${k} `;
	const singular = ` ${k.split(" ").map((w) => w.length > 3 ? w.replace(/s$/, "") : w).join(" ")} `;
	for (const [path, re] of RX) {
		if (!re.test(words) && !re.test(singular)) continue;
		const c = findByPath(data.categories, path, type);
		if (c) return c.id;
	}
	for (const c of data.categories) {
		const cn = norm(c.name);
		if (cn.length >= 4 && words.includes(` ${cn} `) && fits(c.id)) return c.id;
	}
	const first = key.split(" ")[0];
	if (first.length >= 4) {
		const r = data.rules.find((x) => x.pattern.split(" ")[0] === first && fits(x.category_id));
		if (r) return r.category_id;
	}
	return null;
}
// src/lib/finance.ts
/** Mês da fatura (mês de fechamento) para uma compra em `date`. */
function invoiceMonthFor(card, date) {
	const { y, m, d } = parts(date);
	if (d <= Math.min(card.closing_day, daysIn(y, m))) return ymd(y, m, 1);
	const n = new Date(y, m + 1, 1);
	return ymd(n.getFullYear(), n.getMonth(), 1);
}
export { bankFrom, describe, findMatch, fingerprintKey, invoiceMonthFor, parseNotification, suggestCategory };
