// GERADO por npm run lembretes a partir de src/lib (nao edite a mao).
// src/lib/defaults.ts
const DEFAULT_NOTIFY = {
	bills: true,
	budget: true,
	subscriptions: true,
	projection: true,
	goals: true,
	reports: true
};
// src/lib/format.ts
const brlFmt = new Intl.NumberFormat("pt-BR", {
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
const round2 = (v) => Math.round((v + Number.EPSILON) * 100) / 100;
const brl = (v) => brlFmt.format(round2(v) || 0);
const sum = (arr) => arr.reduce((a, b) => a + b, 0);
const MONTHS = [
	"janeiro",
	"fevereiro",
	"março",
	"abril",
	"maio",
	"junho",
	"julho",
	"agosto",
	"setembro",
	"outubro",
	"novembro",
	"dezembro"
];
const cap = (s) => s ? s[0].toUpperCase() + s.slice(1) : s;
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
const today = () => {
	const t = /* @__PURE__ */ new Date();
	return ymd(t.getFullYear(), t.getMonth(), t.getDate());
};
const addDays = (s, n) => {
	const { y, m, d } = parts(s);
	const t = new Date(y, m, d + n);
	return ymd(t.getFullYear(), t.getMonth(), t.getDate());
};
const addMonths = (s, k) => {
	const { y, m, d } = parts(s);
	const t = new Date(y, m + k, 1);
	return ymd(t.getFullYear(), t.getMonth(), Math.min(d, daysIn(t.getFullYear(), t.getMonth())));
};
const monthStart = (s) => `${s.slice(0, 7)}-01`;
const monthEnd = (s) => {
	const { y, m } = parts(s);
	return ymd(y, m, daysIn(y, m));
};
const diffDays = (a, b) => {
	const x = parts(a), z = parts(b);
	return Math.round((Date.UTC(z.y, z.m, z.d) - Date.UTC(x.y, x.m, x.d)) / 864e5);
};
const fmtDate = (s) => {
	const { y, m, d } = parts(s);
	return `${pad(d)}/${pad(m + 1)}/${y}`;
};
const fmtMonth = (s) => {
	const { y, m } = parts(s);
	return `${cap(MONTHS[m])} de ${y}`;
};
/** Normaliza texto: minúsculas, sem acentos, sem pontuação. */
const norm = (s) => String(s ?? "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9&$ ]+/g, " ").replace(/\s+/g, " ").trim();
// src/lib/debts.ts
/**
* Parcelas de dívida que ainda não têm pagamento no mês (atrasadas há até 30 dias e futuras até `until`).
* Mês com pagamento ligado à dívida (feito ou já lançado) não gera parcela, para não contar duas vezes.
*/
function debtDues(data, until, t = today()) {
	const out = [];
	const since = addDays(t, -30);
	for (const d of data.debts ?? []) {
		if (d.archived || !d.monthly_payment || !d.due_day) continue;
		const pays = data.transactions.filter((x) => x.debt_id === d.id && x.type === "despesa");
		let left = round2(d.amount_total - sum(pays.map((x) => x.amount)));
		const months = new Set(pays.map((x) => x.date.slice(0, 7)));
		for (let m = monthStart(since); m <= until && left > .005; m = addMonths(m, 1)) {
			const { y, m: mm } = parts(m);
			const date = ymd(y, mm, Math.min(d.due_day, daysIn(y, mm)));
			if (date < since || date > until || date < d.started_on || months.has(m.slice(0, 7))) continue;
			const amount = round2(Math.min(d.monthly_payment, left));
			out.push({
				debt: d,
				date,
				amount
			});
			left = round2(left - amount);
		}
	}
	return out.sort((a, b) => a.date.localeCompare(b.date));
}
// src/lib/finance.ts
const clamp01 = (v) => Math.max(0, Math.min(1, v));
const median = (a) => {
	if (!a.length) return 0;
	const s = [...a].sort((x, y) => x - y), h = s.length >> 1;
	return s.length % 2 ? s[h] : (s[h - 1] + s[h]) / 2;
};
function catIndex(cats) {
	const byId = new Map(cats.map((c) => [c.id, c]));
	const root = (id) => {
		let c = id ? byId.get(id) : void 0;
		while (c?.parent_id) c = byId.get(c.parent_id);
		return c;
	};
	return {
		byId,
		root
	};
}
function kindOf(t, idx) {
	const r = idx.root(t.category_id);
	if (r) return r.kind;
	return t.type === "receita" ? "receita" : "estilo";
}
/** Mês da fatura (mês de fechamento) para uma compra em `date`. */
function invoiceMonthFor(card, date) {
	const { y, m, d } = parts(date);
	if (d <= Math.min(card.closing_day, daysIn(y, m))) return ymd(y, m, 1);
	const n = new Date(y, m + 1, 1);
	return ymd(n.getFullYear(), n.getMonth(), 1);
}
function invoiceDates(card, month) {
	const { y, m } = parts(month);
	const closing = ymd(y, m, Math.min(card.closing_day, daysIn(y, m)));
	const dm = card.due_day > card.closing_day ? new Date(y, m, 1) : new Date(y, m + 1, 1);
	return {
		closing,
		due: ymd(dm.getFullYear(), dm.getMonth(), Math.min(card.due_day, daysIn(dm.getFullYear(), dm.getMonth())))
	};
}
function cardInvoices(card, txs, t = today()) {
	const map = /* @__PURE__ */ new Map();
	const get = (month) => {
		let inv = map.get(month);
		if (!inv) {
			const { closing, due } = invoiceDates(card, month);
			inv = {
				card,
				month,
				closing,
				due,
				total: 0,
				paid: 0,
				remaining: 0,
				status: "aberta",
				items: []
			};
			map.set(month, inv);
		}
		return inv;
	};
	for (const x of txs) {
		if (x.card_id !== card.id) continue;
		const month = x.invoice_month || invoiceMonthFor(card, x.date);
		if (x.type === "despesa" && x.status === "previsto") continue;
		const inv = get(month);
		if (x.type === "despesa") {
			inv.total += x.amount;
			inv.items.push(x);
		} else if (x.type === "receita") {
			inv.total -= x.amount;
			inv.items.push(x);
		} else if (x.type === "pagamento_fatura") inv.paid += x.amount;
	}
	for (const inv of map.values()) {
		inv.total = round2(inv.total);
		inv.paid = round2(inv.paid);
		inv.remaining = round2(Math.max(0, inv.total - inv.paid));
		inv.status = t <= inv.closing ? "aberta" : inv.remaining <= .005 ? "paga" : t > inv.due ? "vencida" : "fechada";
	}
	return [...map.values()].sort((a, b) => a.month.localeCompare(b.month));
}
function accountBalance(acc, txs, upTo = "9999-12-31") {
	let bal = acc.opening_balance;
	for (const x of txs) {
		if (x.status !== "pago" || x.date > upTo) continue;
		if (x.type === "receita" && !x.card_id && x.account_id === acc.id) bal += x.amount;
		else if (x.type === "despesa" && !x.card_id && x.account_id === acc.id) bal -= x.amount;
		else if (x.type === "transferencia") {
			if (x.account_id === acc.id) bal -= x.amount;
			if (x.to_account_id === acc.id) bal += x.amount;
		} else if (x.type === "pagamento_fatura" && x.account_id === acc.id) bal -= x.amount;
	}
	return round2(bal);
}
function balances(data, upTo = "9999-12-31", t = today()) {
	const byAccount = /* @__PURE__ */ new Map();
	let available = 0, invested = 0;
	for (const a of data.accounts) {
		const b = accountBalance(a, data.transactions, upTo);
		byAccount.set(a.id, b);
		if (a.archived) continue;
		if (a.kind === "investimento") invested += b;
		else available += b;
	}
	let cardDebt = 0;
	for (const x of data.transactions) {
		if (!x.card_id || x.date > upTo) continue;
		if (x.type === "despesa" && x.status !== "previsto") cardDebt += x.amount;
		else if (x.type === "receita" || x.type === "pagamento_fatura") cardDebt -= x.amount;
	}
	cardDebt = Math.max(0, cardDebt);
	const reserved = round2(sum(data.allocations.filter((a) => a.date <= upTo).map((a) => a.amount)));
	return {
		byAccount,
		available: round2(available),
		invested: round2(invested),
		cardDebt: round2(cardDebt),
		reserved,
		netWorth: round2(available + invested - cardDebt)
	};
}
function monthMetrics(data, month) {
	const idx = catIndex(data.categories);
	const from = monthStart(month), to = monthEnd(month);
	let income = 0, incomePending = 0, incomeForecast = 0, expenses = 0, expensesPaid = 0, expensesForecast = 0;
	let essential = 0, lifestyle = 0, investment = 0;
	const byCategory = /* @__PURE__ */ new Map();
	for (const x of data.transactions) {
		if (x.date < from || x.date > to) continue;
		if (x.type === "receita" && !x.card_id) {
			if (x.status === "pago") income += x.amount;
			else if (x.status === "pendente") incomePending += x.amount;
			else incomeForecast += x.amount;
		} else if (x.type === "despesa") {
			if (x.status === "previsto") {
				expensesForecast += x.amount;
				continue;
			}
			expenses += x.amount;
			if (x.status === "pago") expensesPaid += x.amount;
			const k = kindOf(x, idx);
			if (k === "essencial") essential += x.amount;
			else if (k === "investimento") investment += x.amount;
			else lifestyle += x.amount;
			const r = idx.root(x.category_id)?.id ?? "";
			byCategory.set(r, (byCategory.get(r) ?? 0) + x.amount);
		}
	}
	const totalIncome = income + incomePending;
	const consumption = essential + lifestyle;
	return {
		month: from,
		income: round2(income),
		incomePending: round2(incomePending),
		incomeForecast: round2(incomeForecast),
		expenses: round2(expenses),
		expensesPaid: round2(expensesPaid),
		expensesForecast: round2(expensesForecast),
		essential: round2(essential),
		lifestyle: round2(lifestyle),
		investment: round2(investment),
		consumption: round2(consumption),
		savings: round2(totalIncome - consumption),
		byCategory
	};
}
/** Média mensal dos últimos meses completos que têm movimentações. */
function averages(data, months = 3, t = today()) {
	const list = [];
	for (let i = 1; i <= months; i++) {
		const mm = monthMetrics(data, monthStart(addMonths(monthStart(t), -i)));
		if (mm.income + mm.incomePending + mm.expenses > 0) list.push(mm);
	}
	const avg = (f) => list.length ? sum(list.map(f)) / list.length : 0;
	return {
		months: list.length,
		income: avg((x) => x.income + x.incomePending),
		expenses: avg((x) => x.expenses),
		essential: avg((x) => x.essential),
		lifestyle: avg((x) => x.lifestyle),
		consumption: avg((x) => x.consumption),
		list
	};
}
function goalProgress(g, allocations, t = today()) {
	const saved = round2(sum(allocations.filter((a) => a.goal_id === g.id).map((a) => a.amount)));
	const left = round2(Math.max(0, g.target - saved));
	const pctDone = g.target ? clamp01(saved / g.target) : 0;
	let monthsLeft = null, monthly = null, onTrack = true;
	if (g.deadline) {
		const a = parts(t), d = parts(g.deadline);
		monthsLeft = d.y * 12 + d.m - (a.y * 12 + a.m) + 1;
		monthly = monthsLeft > 0 ? round2(left / monthsLeft) : null;
		if (g.created_at) {
			const total = Math.max(1, diffDays(g.created_at.slice(0, 10), g.deadline));
			const elapsed = clamp01(diffDays(g.created_at.slice(0, 10), t) / total);
			onTrack = pctDone + .05 >= elapsed;
		}
	}
	const since = addMonths(monthStart(t), -2);
	const pace = sum(allocations.filter((a) => a.goal_id === g.id && a.date >= since).map((a) => a.amount)) / 3;
	const thisMonth = sum(allocations.filter((a) => a.goal_id === g.id && a.date >= monthStart(t)).map((a) => a.amount));
	return {
		saved,
		left,
		pct: pctDone,
		monthsLeft,
		monthly,
		onTrack,
		pace: round2(pace),
		thisMonth: round2(thisMonth),
		done: left <= 0
	};
}
function variablePace(data, t = today()) {
	const idx = catIndex(data.categories);
	const since = addDays(t, -60);
	const list = data.transactions.filter((x) => x.type === "despesa" && x.status === "pago" && x.date >= since && x.date <= t && x.recurrence === "nenhuma" && !x.installment_group && kindOf(x, idx) !== "investimento");
	return round2(sum(list.map((x) => x.amount)) / 60);
}
function detectRecurring(data, t = today()) {
	const idx = catIndex(data.categories);
	const since = monthStart(addMonths(t, -6));
	const groups = /* @__PURE__ */ new Map();
	for (const x of data.transactions) {
		if (x.type !== "despesa" || x.installment_group || x.date < since || x.date > t) continue;
		const root = idx.root(x.category_id);
		if (root && /^(mercado|alimentacao|lazer|compras)$/.test(norm(root.name)) && x.recurrence === "nenhuma") continue;
		const k = x.recurrence_group ?? norm(x.description).replace(/\d+/g, "").trim();
		if (!k) continue;
		const arr = groups.get(k) ?? [];
		arr.push(x);
		groups.set(k, arr);
	}
	const out = [];
	for (const [key, arr] of groups) {
		const done = arr.filter((x) => x.status === "pago").sort((a, b) => a.date.localeCompare(b.date));
		const months = new Set(arr.map((x) => x.date.slice(0, 7))).size;
		const declared = arr.some((x) => x.recurrence !== "nenhuma");
		if (!declared && (months < 2 || arr.length > months * 1.5)) continue;
		const amounts = arr.map((x) => x.amount);
		const med = median(amounts);
		if (!declared && amounts.some((a) => Math.abs(a - med) / med > .12)) continue;
		const last = (done.length ? done : arr).at(-1);
		const prevDone = done.length > 1 ? done[done.length - 2] : null;
		const root = idx.root(last.category_id);
		const futureOcc = arr.filter((x) => x.date > t && x.status !== "pago").sort((a, b) => a.date.localeCompare(b.date))[0];
		out.push({
			key,
			name: last.description,
			amount: last.amount,
			previous: prevDone?.amount ?? null,
			months,
			last,
			next: futureOcc?.date ?? addMonths(last.date, 1),
			categoryId: last.category_id,
			priceChanged: !!prevDone && Math.abs(prevDone.amount - last.amount) > .009,
			isSubscription: !!root && norm(root.name) === "assinaturas",
			annual: round2(last.amount * 12)
		});
	}
	return out.sort((a, b) => b.amount - a.amount);
}
function budgetFor(data, categoryId, month) {
	const m = monthStart(month);
	return data.budgets.find((b) => b.category_id === categoryId && b.month === m) ?? data.budgets.find((b) => b.category_id === categoryId && !b.month) ?? null;
}
function budgetRows(data, month) {
	const mm = monthMetrics(data, month);
	const prev = averages(data, 3, month);
	return data.categories.filter((c) => !c.parent_id && (c.kind === "essencial" || c.kind === "estilo" || c.kind === "investimento")).map((c) => {
		const b = budgetFor(data, c.id, month);
		const spent = round2(mm.byCategory.get(c.id) ?? 0);
		const avg = prev.list.length ? round2(sum(prev.list.map((x) => x.byCategory.get(c.id) ?? 0)) / prev.list.length) : 0;
		return {
			cat: c,
			budget: b?.amount ?? 0,
			budgetRow: b,
			spent,
			avg,
			pct: b?.amount ? spent / b.amount : 0,
			suggested: avg ? Math.ceil(avg / 10) * 10 : 0
		};
	}).sort((a, b) => b.spent - a.spent || b.budget - a.budget);
}
// src/lib/planned.ts
const isPlanned = (x) => x.type === "despesa" && x.status !== "pago" && x.recurrence === "nenhuma" && !x.installment_group;
// src/lib/risk.ts
/**
* Saldo dia a dia. "balance" conta as entradas previstas; "certain" só as confirmadas ("para receber").
* Entradas com data vencida não contam: ainda não chegaram.
*/
function cashflow(data, t = today(), days = 60) {
	const until = addDays(t, days);
	const events = [];
	const at = (d) => d < t ? t : d;
	for (const x of data.transactions) {
		if (x.status === "pago" || x.card_id || x.date > until) continue;
		if (x.type === "despesa") events.push({
			date: at(x.date),
			label: x.description,
			amount: -x.amount,
			certain: true
		});
		else if (x.type === "receita" && x.date >= t) events.push({
			date: x.date,
			label: x.description,
			amount: x.amount,
			certain: x.status === "pendente"
		});
	}
	for (const c of data.cards) {
		const byMonth = /* @__PURE__ */ new Map();
		for (const x of data.transactions) if (x.card_id === c.id && x.type === "despesa" && x.status === "previsto" && x.invoice_month) byMonth.set(x.invoice_month, (byMonth.get(x.invoice_month) ?? 0) + x.amount);
		for (const inv of cardInvoices(c, data.transactions, t)) {
			const total = inv.remaining + (byMonth.get(inv.month) ?? 0);
			byMonth.delete(inv.month);
			if (total > 0 && inv.due <= until) events.push({
				date: at(inv.due),
				label: `Fatura ${c.name}`,
				amount: -round2(total),
				certain: true
			});
		}
		for (const [m, v] of byMonth) {
			const due = invoiceDates(c, m).due;
			if (due <= until && due >= t) events.push({
				date: due,
				label: `Fatura ${c.name}`,
				amount: -round2(v),
				certain: true
			});
		}
	}
	for (const d of debtDues(data, until, t)) events.push({
		date: at(d.date),
		label: `Parcela ${d.debt.name}`,
		amount: -d.amount,
		certain: true
	});
	const pace = variablePace(data, t);
	const start = balances(data, "9999-12-31", t).available;
	const series = [];
	let bal = start, sure = start;
	for (let d = t; d <= until; d = addDays(d, 1)) {
		for (const e of events) if (e.date === d) {
			bal += e.amount;
			if (e.certain) sure += e.amount;
		}
		if (d > t) {
			bal -= pace;
			sure -= pace;
		}
		series.push({
			date: d,
			balance: round2(bal),
			certain: round2(sure)
		});
	}
	const low = (k) => series.reduce((m, s) => s[k] < m[k] ? s : m, series[0]);
	const firstNeg = (k) => series.find((s) => s[k] < -.005) ?? null;
	return {
		start,
		pace,
		until,
		events: events.sort((a, b) => a.date.localeCompare(b.date)),
		series,
		min: low("balance"),
		minCertain: low("certain"),
		negative: firstNeg("balance"),
		negativeCertain: firstNeg("certain")
	};
}
// src/lib/alerts.ts
function computeAlerts(data, t = today()) {
	const prefs = {
		...DEFAULT_NOTIFY,
		...data.profile.settings.notify
	};
	const out = [];
	if (prefs.bills) {
		for (const x of data.transactions) {
			const planned = x.status === "previsto" && isPlanned(x);
			if (x.type !== "despesa" || x.status === "pago" || x.card_id && !planned) continue;
			const n = diffDays(t, x.date);
			if (n < -30 || n > (planned ? 7 : 3)) continue;
			if (planned) {
				out.push({
					id: `conta:${x.id}`,
					kind: "bills",
					level: n < 0 ? "alta" : "media",
					to: "/programados",
					due: x.date,
					title: n < 0 ? `${x.description}: a data passou` : n === 0 ? `Hoje: ${x.description}` : n === 1 ? `Amanhã: ${x.description}` : `Em ${n} dias: ${x.description}`,
					text: `${brl(x.amount)} programado${n > 1 ? " · dá tempo de se organizar" : ""}`
				});
				continue;
			}
			out.push({
				id: `conta:${x.id}`,
				kind: "bills",
				level: n < 0 ? "alta" : "media",
				to: "/calendario",
				due: x.date,
				title: n < 0 ? `${x.description} está atrasada` : n === 0 ? `${x.description} vence hoje` : n === 1 ? `${x.description} vence amanhã` : `${x.description} vence em ${n} dias`,
				text: brl(x.amount)
			});
		}
		for (const c of data.cards) for (const inv of cardInvoices(c, data.transactions, t)) {
			if (inv.remaining <= 0) continue;
			const n = diffDays(t, inv.due);
			if (n < -30 || n > 3) continue;
			out.push({
				id: `fatura:${c.id}:${inv.month}`,
				kind: "bills",
				level: n < 0 ? "alta" : "media",
				to: "/contas",
				due: inv.due,
				title: n < 0 ? `Fatura do ${c.name} vencida` : n === 0 ? `Fatura do ${c.name} vence hoje` : n === 1 ? `Sua fatura do ${c.name} vence amanhã` : `Fatura do ${c.name} vence em ${n} dias`,
				text: brl(inv.remaining)
			});
		}
	}
	if (prefs.bills) for (const d of debtDues(data, addDays(t, 3), t)) {
		const n = diffDays(t, d.date), name = `Parcela ${d.debt.name}`;
		out.push({
			id: `divida:${d.debt.id}`,
			kind: "bills",
			level: n < 0 ? "alta" : "media",
			to: "/dividas",
			due: d.date,
			text: brl(d.amount),
			title: n < 0 ? `${name} está atrasada` : n === 0 ? `${name} vence hoje` : n === 1 ? `${name} vence amanhã` : `${name} vence em ${n} dias`
		});
	}
	if (prefs.budget) for (const r of budgetRows(data, t)) {
		if (!r.budget || r.pct < .8) continue;
		out.push({
			id: `orc:${r.cat.id}:${r.pct > 1 ? "estourou" : "80"}:${t.slice(0, 7)}`,
			kind: "budget",
			level: r.pct > 1 ? "alta" : "media",
			to: "/orcamentos",
			title: r.pct > 1 ? `${r.cat.name} passou do orçamento` : `Você atingiu ${Math.round(r.pct * 100)}% do orçamento de ${r.cat.name.toLowerCase()}`,
			text: `${brl(r.spent)} de ${brl(r.budget)}`
		});
	}
	if (prefs.subscriptions) for (const r of detectRecurring(data, t)) {
		if (!r.priceChanged || r.previous == null || r.amount <= r.previous || diffDays(r.last.date, t) > 35) continue;
		out.push({
			id: `assin:${r.key}:${r.amount}`,
			kind: "subscriptions",
			level: "media",
			to: "/assinaturas",
			title: `${r.name} ficou mais cara`,
			text: `${brl(r.previous)} → ${brl(r.amount)} por mês`
		});
	}
	if (prefs.projection) {
		const f = cashflow(data, t, 30);
		if (f.negative) out.push({
			id: `proj:${f.negative.date.slice(0, 7)}`,
			kind: "projection",
			level: "alta",
			to: "/prevencao",
			title: `Pode faltar dinheiro em ${fmtDate(f.negative.date).slice(0, 5)}`,
			text: `Faltam até ${brl(-f.min.balance)}. Veja o que fazer.`
		});
	}
	if (prefs.goals) for (const g of data.goals) {
		if (g.archived) continue;
		const gp = goalProgress(g, data.allocations, t);
		if (!gp.done && gp.pct >= .9) out.push({
			id: `meta:${g.id}:90`,
			kind: "goals",
			level: "info",
			to: "/metas",
			title: `Você está perto de atingir “${g.name}”`,
			text: `Faltam ${brl(gp.left)}`
		});
	}
	if (prefs.reports && parts(t).d <= 3 && data.transactions.some((x) => x.date.startsWith(addMonths(t, -1).slice(0, 7)))) out.push({
		id: `rel:${addMonths(t, -1).slice(0, 7)}`,
		kind: "reports",
		level: "info",
		to: "/relatorios",
		title: "Seu relatório financeiro mensal está disponível",
		text: fmtMonth(addMonths(t, -1))
	});
	const rank = {
		alta: 0,
		media: 1,
		info: 2
	};
	return out.sort((a, b) => rank[a.level] - rank[b.level]);
}
export { computeAlerts, diffDays };
