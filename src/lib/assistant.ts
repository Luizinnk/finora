// Assistente financeiro: responde com base nos dados reais e sempre mostra as premissas.
// Não usa IA externa — as contas são feitas aqui, a partir das suas movimentações.
import type { DataSet } from './types'
import { addMonths, brl, fmtMonth, monthStart, norm, parseMoney, pct, plural, round2, sum, today as todayFn } from './format'
import {
  cardInvoices, averages, catIndex, categoryTrends, detectRecurring, healthScore, monthMetrics, monthlyCommitments,
  projection, safeToSpend, unusualExpenses, budgetRows, balances, goalProgress,
} from './finance'

export interface Answer { title: string; lines: string[]; premises: string[]; tone?: 'good' | 'warn' | 'bad' | 'info' }

export const SUGGESTIONS = [
  'Quanto posso gastar hoje?',
  'Quanto dinheiro tenho em todos os bancos?',
  'Quanto gastei com comida neste mês?',
  'Onde estou gastando demais?',
  'Posso comprar algo de R$ 500?',
  'Quanto posso economizar?',
  'Quais assinaturas estou pagando?',
  'Como estará meu dinheiro no próximo mês?',
  'Quando conseguirei juntar R$ 10.000?',
  'Como está minha saúde financeira?',
]

/** Palavras do dia a dia → categoria. */
const SYNONYMS: Record<string, string> = {
  comida: 'alimentacao', comer: 'alimentacao', lanche: 'alimentacao', restaurante: 'alimentacao', delivery: 'alimentacao',
  carro: 'transporte', gasolina: 'transporte', combustivel: 'transporte', onibus: 'transporte',
  remedio: 'saude', farmacia: 'saude', medico: 'saude', casa: 'moradia', aluguel: 'moradia',
  roupa: 'compras', roupas: 'compras', diversao: 'lazer', viagem: 'lazer', presente: 'presentes', presentes: 'presentes',
}

const moneyIn = (q: string) => {
  const m = q.match(/r\$\s*([\d.,]+)\s*(mil|k)?|([\d.,]+)\s*(mil|k|reais)/i)
  if (!m) return null
  const raw = m[1] ?? m[3]
  const mult = /mil|k/i.test(m[2] ?? m[4] ?? '') ? 1000 : 1
  const v = parseMoney(raw)
  return Number.isNaN(v) ? null : v * mult
}

/** Quanto sobra por mês em média (renda − consumo), base dos cálculos de prazo e compra. */
function monthlySurplus(data: DataSet, t: string) {
  const avg = averages(data, 3, t)
  if (avg.months) return { value: round2(avg.income - avg.consumption), basis: `média de ${avg.months} ${plural(avg.months, 'mês fechado', 'meses fechados')} (receitas ${brl(avg.income)} − gastos ${brl(avg.consumption)})` }
  const mm = monthMetrics(data, t)
  const income = Math.max(mm.income + mm.incomePending, data.profile.monthly_income)
  return { value: round2(income - mm.consumption), basis: `mês atual (receitas ${brl(income)} − gastos até agora ${brl(mm.consumption)})` }
}

export function ask(question: string, data: DataSet, t = todayFn()): Answer {
  const q = norm(question)
  const idx = catIndex(data.categories)
  const noData = !data.transactions.length

  if (noData && !/saude|ajuda/.test(q)) {
    return { title: 'Ainda não tenho dados para responder', tone: 'info', lines: ['Cadastre suas contas e algumas movimentações (ou importe um extrato) para eu calcular com os seus números.'], premises: ['Eu nunca invento valores: tudo vem das suas movimentações.'] }
  }

  // ----- Quanto tenho em todos os bancos? -----
  if (/(quanto|qto) (de )?(dinheiro )?(eu )?tenho|todos os bancos|todas as contas|minhas contas|dinheiro (no|nos) banco/.test(q) && !/proximo mes/.test(q)) {
    const b = balances(data, '9999-12-31', t)
    const accs = data.accounts.filter((a) => !a.archived)
    return {
      title: `Você tem ${brl(b.available)} nas suas contas`, tone: b.available < 0 ? 'bad' : 'info',
      lines: [
        ...accs.filter((a) => a.kind !== 'investimento').map((a) => `• ${a.name}: **${brl(b.byAccount.get(a.id) ?? 0)}**`),
        ...(b.invested ? [`Investido: ${brl(b.invested)} (fora do dinheiro disponível).`] : []),
        ...(b.cardDebt ? [`Cartões em aberto: ${brl(b.cardDebt)} (ainda vai sair das contas).`] : []),
      ],
      premises: ['Saldo = saldo inicial de cada conta + tudo que já foi pago ou recebido nela.', 'Limite de cartão não é dinheiro disponível.'],
    }
  }

  // ----- Como estará meu dinheiro no próximo mês? -----
  if (/proximo mes|mes que vem/.test(q)) {
    const p = projection(data, t)
    const next = monthStart(addMonths(monthStart(t), 1)), end = addMonths(next, 1)
    let ins = 0, outs = 0
    for (const x of data.transactions) {
      if (x.date < next || x.date >= end || x.status === 'pago') continue
      if (x.type === 'receita' && !x.card_id) ins += x.amount
      else if (x.type === 'despesa' && !x.card_id) outs += x.amount
    }
    let invoices = 0
    for (const c of data.cards) for (const inv of cardInvoicesFor(c, data, t)) if (inv.due >= next && inv.due < end) invoices += inv.remaining > 0 ? inv.remaining : inv.total
    const days = 30
    const everyday = round2(p.pace * days)
    const final = round2(p.end + ins - outs - invoices - everyday)
    return {
      title: `No fim do próximo mês: cerca de ${brl(final)}`, tone: final < 0 ? 'bad' : final < everyday ? 'warn' : 'good',
      lines: [
        `Começa com o que deve sobrar neste mês: **${brl(p.end)}**.`,
        `Entra o que já está previsto: **+${brl(ins)}**.`,
        `Sai: contas e parcelas previstas **−${brl(outs)}**, faturas **−${brl(invoices)}** e o dia a dia **−${brl(everyday)}**.`,
        final < 0 ? 'Se nada mudar, vai faltar dinheiro. Vale cortar gastos variáveis ou adiar compras.' : 'Se o ritmo continuar, você fecha o próximo mês no azul.',
      ],
      premises: [`Dia a dia: ${brl(p.pace)}/dia (média dos últimos 60 dias).`, 'Só conta receitas que já estão cadastradas; nada é garantido.', 'Faturas: valor que vence no próximo mês.'],
    }
  }

  // ----- Quanto posso gastar? -----
  if (/quanto (posso|da pra|consigo) gastar|posso gastar|gastar hoje|limite (de|para) gasto/.test(q)) {
    const s = safeToSpend(data, t)
    const lines = s.free > 0
      ? [`Hoje você pode gastar até **${brl(s.perDay)}** sem comprometer suas obrigações.`, `Na semana: até ${brl(s.perWeek)}. Até o fim do mês: até ${brl(s.perMonth)} (${s.daysLeft} ${plural(s.daysLeft, 'dia', 'dias')}).`]
      : [`Neste momento **não há folga**: suas obrigações até o fim do mês passam do dinheiro disponível em ${brl(-s.free)}.`, 'Evite gastos que não sejam essenciais até a próxima receita.']
    if (s.incomeForecast > 0) lines.push(`Se as receitas apenas previstas (${brl(s.incomeForecast)}) se confirmarem, o valor por dia sobe para ${brl(s.perDayForecast)}.`)
    return { title: 'Quanto você pode gastar', tone: s.free > 0 ? 'good' : 'bad', lines, premises: s.items.filter((i) => i.amount).map((i) => `${i.sign > 0 ? '+' : '−'} ${i.label}: ${brl(i.amount)}`) }
  }

  // ----- Posso comprar X de R$ Y? -----
  if (/posso comprar|da pra comprar|consigo comprar|vale a pena comprar|simul/.test(q)) {
    const price = moneyIn(question)
    if (!price) return { title: 'Qual é o valor?', tone: 'info', lines: ['Me diga o valor, por exemplo: “Posso comprar um celular de R$ 2.000?” ou “em 10x”.'], premises: [] }
    const inst = Number(q.match(/(\d{1,2})\s*(x|vezes|parcelas)/)?.[1] ?? 1)
    const s = safeToSpend(data, t)
    const sur = monthlySurplus(data, t)
    const p = data.profile
    const income = averages(data, 3, t).income || p.monthly_income
    if (inst > 1) {
      const parcel = round2(price / inst)
      const commit = monthlyCommitments(data, t)
      const after = income ? (commit + parcel) / income : 0
      const ok = parcel <= sur.value * 0.5 && after <= 0.5
      return {
        title: ok ? `Sim, cabe no orçamento em ${inst}x` : `Cuidado: ${inst}x de ${brl(parcel)} aperta o orçamento`, tone: ok ? 'good' : 'warn',
        lines: [
          `A parcela seria de **${brl(parcel)}** por ${inst} meses.`,
          `Sua sobra média é de ${brl(sur.value)} por mês: a parcela usaria ${sur.value > 0 ? pct(parcel / sur.value) : 'mais do que'} dela.`,
          income ? `Contas fixas e parcelas passariam de ${pct(commit / income)} para ${pct(after)} da renda (referência: até 50%).` : '',
          ok ? 'Dá para assumir sem comprometer o essencial.' : 'Considere juntar parte do valor antes, aumentar a entrada ou escolher menos parcelas sem juros.',
        ].filter(Boolean),
        premises: [`Sobra mensal: ${sur.basis}.`, `Compromissos do próximo mês: ${brl(commit)}.`, 'Considera parcelas sem juros.'],
      }
    }
    const free = s.free
    const ok = free >= price
    const reserve = balances(data, '9999-12-31', t).reserved
    return {
      title: ok ? 'Sim, cabe no seu dinheiro livre' : free > 0 ? 'Hoje não cabe à vista' : 'Agora não é um bom momento', tone: ok ? 'good' : 'warn',
      lines: [
        ok ? `Depois da compra, ainda sobrariam ${brl(free - price)} livres até o fim do mês.` : `Seu dinheiro livre até o fim do mês é ${brl(Math.max(0, free))}; faltam ${brl(price - Math.max(0, free))}.`,
        !ok && sur.value > 0 ? `Guardando a sua sobra média (${brl(sur.value)}/mês), você junta o valor em cerca de ${Math.ceil((price - Math.max(0, free)) / sur.value)} ${plural(Math.ceil((price - Math.max(0, free)) / sur.value), 'mês', 'meses')}.` : '',
        !ok ? `Parcelar em 10x daria ${brl(price / 10)} por mês — pergunte “posso comprar de ${brl(price)} em 10x?” para eu avaliar.` : '',
        reserve ? `Não considerei o dinheiro reservado para metas (${brl(reserve)}): usá-lo atrasaria seus objetivos.` : '',
      ].filter(Boolean),
      premises: s.items.filter((i) => i.amount).map((i) => `${i.sign > 0 ? '+' : '−'} ${i.label}: ${brl(i.amount)}`),
    }
  }

  // ----- Onde estou gastando demais? -----
  if (/gastando (demais|muito|mais)|onde (estou|eu) gast|gasto excessivo|excesso/.test(q)) {
    const trends = categoryTrends(data, t).filter((x) => x.diff > 0)
    const rows = budgetRows(data, t).filter((r) => r.budget > 0 && r.spent > r.budget)
    const mm = monthMetrics(data, t)
    const income = mm.income + mm.incomePending || data.profile.monthly_income
    const top = [...mm.byCategory.entries()].sort((a, b) => b[1] - a[1]).slice(0, 3)
    const lines: string[] = []
    for (const x of trends.slice(0, 3)) lines.push(`**${x.name}**: ${brl(x.now)} até agora, ${pct(x.rel)} acima da sua média (${brl(x.avg)}).`)
    for (const r of rows.slice(0, 3)) lines.push(`**${r.cat.name}** passou ${brl(r.spent - r.budget)} do orçamento (${brl(r.spent)} de ${brl(r.budget)}).`)
    if (income && mm.lifestyle / income > (data.profile.budget_split.estilo / 100)) lines.push(`Estilo de vida está em ${pct(mm.lifestyle / income)} da renda (sua meta: até ${data.profile.budget_split.estilo}%).`)
    const unusual = unusualExpenses(data, t)[0]
    if (unusual) lines.push(`Gasto fora do padrão: ${unusual.tx.description} de ${brl(unusual.tx.amount)} (~${Math.round(unusual.ratio)}x o normal da categoria).`)
    if (!lines.length) lines.push('Nenhuma categoria está fora do seu padrão neste mês. 👏', `Maiores gastos: ${top.map(([id, v]) => `${idx.byId.get(id)?.name ?? 'Sem categoria'} (${brl(v)})`).join(', ')}.`)
    return { title: 'Onde o dinheiro está indo além do normal', tone: lines.length > 2 ? 'warn' : 'info', lines, premises: ['Comparação com a média dos 3 meses anteriores, no mesmo período do mês.', 'Orçamentos configurados em Orçamentos.'] }
  }

  // ----- Como economizar R$ X? -----
  if (/economizar|poupar|guardar mais|cortar/.test(q)) {
    const goal = moneyIn(question) ?? 300
    const avg = averages(data, 3, t)
    const base = avg.months ? avg.list : [monthMetrics(data, t)]
    const catAvg = new Map<string, number>()
    for (const mm of base) for (const [id, v] of mm.byCategory) catAvg.set(id, (catAvg.get(id) ?? 0) + v / base.length)
    const subs = detectRecurring(data, t).filter((r) => r.isSubscription)
    const plan: { label: string; value: number }[] = []
    let left = goal
    const lifestyle = [...catAvg.entries()].map(([id, v]) => ({ c: idx.byId.get(id), v })).filter((x) => x.c?.kind === 'estilo').sort((a, b) => b.v - a.v)
    if (subs.length) { const v = round2(Math.min(left, sum(subs.slice(0, 2).map((s) => s.amount)))); plan.push({ label: `Revisar assinaturas (${subs.slice(0, 2).map((s) => s.name).join(', ')})`, value: v }); left -= v }
    for (const x of lifestyle) {
      if (left <= 0) break
      const cut = round2(Math.min(left, x.v * 0.25))
      if (cut < 20) continue
      plan.push({ label: `Reduzir 25% em ${x.c!.name} (média ${brl(x.v)}/mês)`, value: cut })
      left -= cut
    }
    const reached = round2(goal - Math.max(0, left))
    return {
      title: reached >= goal ? `Um plano para economizar ${brl(goal)} por mês` : `Dá para chegar a ${brl(reached)} sem mexer no essencial`, tone: reached >= goal ? 'good' : 'warn',
      lines: [...plan.map((p) => `• ${p.label}: **${brl(p.value)}**`), reached < goal ? `Para o restante (${brl(goal - reached)}), seria preciso aumentar a renda ou revisar gastos essenciais (moradia, contas).` : 'Programe esse valor para ir direto para uma meta no início do mês.'],
      premises: [`Médias de ${base.length} ${plural(base.length, 'mês', 'meses')}.`, 'Cortes limitados a 25% por categoria de estilo de vida para serem realistas.', 'Gastos essenciais não foram cortados.'],
    }
  }

  // ----- Quando junto R$ X? -----
  if (/quando (vou|conseguirei|consigo|eu vou)|juntar|em quanto tempo|quanto tempo/.test(q)) {
    const target = moneyIn(question)
    if (!target) return { title: 'Qual valor você quer juntar?', tone: 'info', lines: ['Por exemplo: “Quando conseguirei juntar R$ 10.000?”'], premises: [] }
    const reserved = balances(data, '9999-12-31', t).reserved
    const sur = monthlySurplus(data, t)
    const allocPace = sum(data.goals.map((g) => goalProgress(g, data.allocations, t).pace))
    const pace = Math.max(sur.value, allocPace)
    const left = Math.max(0, target - reserved)
    if (pace <= 0) return { title: 'No ritmo atual, não dá para prever', tone: 'bad', lines: [`Hoje você gasta tudo o que ganha (sobra média: ${brl(sur.value)}).`, 'Pergunte “como posso economizar R$ 500 por mês?” para montar um plano.'], premises: [`Sobra: ${sur.basis}.`] }
    const months = Math.ceil(left / pace)
    return {
      title: `Em cerca de ${months} ${plural(months, 'mês', 'meses')} (${fmtMonth(monthStart(addMonths(t, months)))})`, tone: 'good',
      lines: [
        `Guardando **${brl(pace)} por mês**, você chega a ${brl(target)}${reserved ? ` (já tem ${brl(reserved)} separados em metas)` : ''}.`,
        `Para chegar em 12 meses, seria preciso guardar ${brl(left / 12)} por mês.`,
      ],
      premises: [`Ritmo usado: ${pace === sur.value ? `sobra mensal — ${sur.basis}` : 'média do que você separou para metas nos últimos 3 meses'}.`, 'Não considera rendimentos de investimentos (projeção conservadora).'],
    }
  }

  // ----- Saúde financeira -----
  if (/saude|nota|como (estou|esta|vai)|situacao|resumo/.test(q)) {
    const h = healthScore(data, t)
    const weak = [...h.items].filter((i) => i.score !== null).sort((a, b) => (a.score ?? 0) - (b.score ?? 0)).slice(0, 3)
    return {
      title: h.score == null ? 'Sem dados suficientes' : `Sua saúde financeira: ${h.score}/100 (${h.level})`, tone: h.score == null ? 'info' : h.score >= 70 ? 'good' : h.score >= 45 ? 'warn' : 'bad',
      lines: weak.map((i) => `**${i.label}** (${i.value}): ${i.action}`),
      premises: ['Critérios: controle de despesas, capacidade de economia, endividamento, reserva de emergência, comprometimento da renda, regularidade dos investimentos e metas.', `Base: ${h.months ? `média de ${h.months} meses fechados` : 'mês atual'}.`],
    }
  }

  // ----- Assinaturas -----
  if (/assinatura|recorrente|mensalidade/.test(q)) {
    const rec = detectRecurring(data, t)
    if (!rec.length) return { title: 'Nenhuma cobrança recorrente encontrada', tone: 'info', lines: ['Com 2 ou mais meses de histórico eu identifico assinaturas e contas fixas automaticamente.'], premises: [] }
    const total = sum(rec.map((r) => r.amount))
    return {
      title: `${rec.length} cobranças recorrentes: ${brl(total)}/mês`, tone: 'info',
      lines: [...rec.slice(0, 8).map((r) => `• ${r.name}: ${brl(r.amount)}/mês (${brl(r.annual)}/ano)${r.priceChanged && r.previous ? ` — subiu de ${brl(r.previous)}` : ''}`), `Total por ano: **${brl(total * 12)}**.`],
      premises: ['Identificadas por valor estável e repetição mensal, ou marcadas como recorrentes.'],
    }
  }

  // ----- Quanto gastei com X? -----
  if (/quanto (eu )?gastei|gastei com|gasto com|quanto foi/.test(q)) {
    const lastMonth = /mes passado|ultimo mes/.test(q)
    const month = lastMonth ? monthStart(addMonths(t, -1)) : monthStart(t)
    const end = addMonths(month, 1)
    const words = q.replace(/\b(quanto|eu|gastei|gasto|gastos|com|de|do|da|em|no|na|neste|nesse|este|esse|mes|passado|ultimo|foi|o|a|os|as|ate|agora|hoje)\b/g, ' ')
      .trim().split(/\s+/).filter((w) => w.length > 2).map((w) => SYNONYMS[w] ?? w)
    const match = data.transactions.filter((x) => x.type === 'despesa' && x.date >= month && x.date < end && x.status !== 'previsto' && words.some((w) => norm(x.description).includes(w) || norm(idx.root(x.category_id)?.name).includes(w) || norm(idx.byId.get(x.category_id ?? '')?.name).includes(w)))
    const total = sum(match.map((x) => x.amount))
    return {
      title: words.length ? `${brl(total)} com “${words.join(' ')}” em ${fmtMonth(month).toLowerCase()}` : 'Sobre o que você quer saber?', tone: 'info',
      lines: words.length ? [`${match.length} ${plural(match.length, 'lançamento', 'lançamentos')}.`, ...match.slice(-5).reverse().map((x) => `• ${x.description}: ${brl(x.amount)}`)] : ['Exemplo: “Quanto gastei com Uber este mês?”'],
      premises: ['Busca pela descrição e pela categoria das despesas.'],
    }
  }

  // ----- Saldo / projeção -----
  if (/saldo|tenho (na conta|de dinheiro)|fim do mes|projec/.test(q)) {
    const b = balances(data, '9999-12-31', t)
    const p = projection(data, t)
    return {
      title: `Saldo disponível: ${brl(b.available)}`, tone: p.end < 0 ? 'bad' : 'info',
      lines: [`Projeção para o fim do mês: **${brl(p.end)}**${p.min.balance < 0 ? ` (fica negativo por volta de ${p.min.date.slice(8)}/${p.min.date.slice(5, 7)})` : ''}.`, `Investido: ${brl(b.invested)} · Cartões em aberto: ${brl(b.cardDebt)} · Patrimônio líquido: ${brl(b.netWorth)}.`],
      premises: [`Ritmo de gastos do dia a dia: ${brl(p.pace)}/dia (média dos últimos 60 dias, sem fixos e parcelas).`, 'Inclui contas pendentes, previstas e faturas que vencem até o fim do mês.'],
    }
  }

  return {
    title: 'Ainda não sei responder isso', tone: 'info',
    lines: ['Eu respondo com os seus números sobre: quanto você pode gastar, se uma compra cabe, onde está gastando demais, como economizar, quando junta um valor, saúde financeira, assinaturas e quanto gastou com algo.'],
    premises: ['Respostas livres com IA generativa ainda não estão ativadas (precisam de uma chave de API configurada no servidor).'],
  }
}

/** Resumo do mês em texto (gerado a partir dos dados, sem IA externa). */
export function monthSummary(data: DataSet, t = todayFn()): string[] {
  if (!data.transactions.length) return ['Ainda não há movimentações. Comece registrando seus gastos ou importe um extrato.']
  const mm = monthMetrics(data, t)
  const prev = monthMetrics(data, addMonths(t, -1))
  const s = safeToSpend(data, t)
  const p = projection(data, t)
  const out: string[] = []
  const inc = mm.income + mm.incomePending
  out.push(`Em ${fmtMonth(t).toLowerCase()} entraram ${brl(mm.income)}${mm.incomePending ? ` (mais ${brl(mm.incomePending)} a receber)` : ''} e saíram ${brl(mm.expenses)} em gastos.`)
  if (prev.expenses) {
    const d = (mm.expenses - prev.expenses) / prev.expenses
    out.push(Math.abs(d) < 0.05 ? 'Os gastos estão no mesmo nível do mês passado.' : `Os gastos estão ${pct(Math.abs(d))} ${d > 0 ? 'acima' : 'abaixo'} do mês passado até agora.`)
  }
  const trend = categoryTrends(data, t)[0]
  if (trend && trend.diff > 0) out.push(`O destaque é ${trend.name}: ${brl(trend.now)}, ${pct(trend.rel)} acima da média.`)
  if (inc) out.push(`Sobra do mês até agora: ${brl(inc - mm.consumption)} (${pct((inc - mm.consumption) / inc)} da renda).`)
  out.push(s.free > 0 ? `Dá para gastar até ${brl(s.perDay)} por dia até o fim do mês com segurança.` : `Atenção: as obrigações até o fim do mês superam o dinheiro livre em ${brl(-s.free)}.`)
  if (p.end < 0) out.push(`No ritmo atual, o saldo pode ficar negativo (${brl(p.end)}) no fim do mês.`)
  return out
}

const cardInvoicesFor = (c: DataSet['cards'][number], data: DataSet, t: string) => cardInvoices(c, data.transactions, t)
