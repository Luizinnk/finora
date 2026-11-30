// Categorização automática: 1) regras aprendidas com você, 2) seu histórico, 3) nomes conhecidos.
import type { Category, DataSet, TxType } from './types'
import { norm } from './format'

// "Categoria" ou "Categoria › Subcategoria" (nomes padrão do FINORA). A ordem importa.
const KEYWORDS: [string, string][] = [
  ['Assinaturas', 'netflix|spotify|prime video|amazon prime|disney|hbo|hbo max|globoplay|youtube premium|deezer|apple music|icloud|google one|chatgpt|claude|paramount|crunchyroll|game pass|psn plus|assinatura'],
  ['Compras › Eletrônicos', 'notebook|celular|iphone|samsung|tv|televisao|fone|tablet|ipad|monitor|computador|playstation|console'],
  ['Compras › Roupas', 'roupa|roupas|tenis|sapato|camiseta|calca|vestido|renner|riachuelo|c&a|zara|shein'],
  ['Presentes › Natal', 'presente de natal|presentes de natal|amigo secreto|amigo oculto'],
  ['Presentes › Aniversários', 'presente de aniversario|aniversario|niver'],
  ['Presentes › Datas comemorativas', 'dia das maes|dia dos pais|dia das criancas|dia dos namorados|pascoa|ovo de pascoa'],
  ['Presentes', 'presente|presentes|lembrancinha|afilhado|afilhada'],
  ['Compras', 'mercado livre|mercadolivre|amazon|shopee|aliexpress|magalu|magazine luiza|americanas|casas bahia|loja'],
  ['Alimentação › Delivery', 'ifood|rappi|uber eats|ze delivery|delivery|aiqfome'],
  ['Alimentação › Café e lanches', 'cafe|cafeteria|starbucks|lanche|lanchonete|padaria|pastel|sorvete|acai|doceria'],
  ['Alimentação › Restaurantes', 'restaurante|almoco|jantar|pizza|pizzaria|hamburguer|burger|mcdonalds|burger king|subway|sushi|churrasco|bar e restaurante|outback|madero'],
  ['Transporte › Aplicativos', 'uber|99|99pop|cabify|taxi|indriver'],
  ['Transporte › Combustível', 'combustivel|gasolina|etanol|alcool|diesel|posto|shell|ipiranga|petrobras|br mania'],
  ['Transporte › Transporte público', 'onibus|metro|trem|bilhete|bilhete unico|brt'],
  ['Transporte › Manutenção do carro', 'oficina|mecanico|pneu|revisao|lava rapido|lavagem|ipva|licenciamento|seguro do carro|estacionamento|pedagio|sem parar|conectcar|veloe'],
  ['Mercado', 'mercado|supermercado|carrefour|atacadao|assai|pao de acucar|extra|hortifruti|feira|sacolao|acougue|sams club|makro|zaffari|guanabara|compras do mes'],
  ['Contas da casa › Luz', 'luz|energia|enel|cemig|copel|celpe|coelba|cpfl|equatorial|light'],
  ['Contas da casa › Água', 'agua|sabesp|copasa|sanepar|cedae|embasa|saneago'],
  ['Contas da casa › Internet', 'internet|wifi|fibra|banda larga'],
  ['Contas da casa › Gás', 'gas|ultragaz|liquigas|comgas'],
  ['Contas da casa › Celular', 'vivo|claro|tim|oi|plano de celular|conta de celular|recarga'],
  ['Moradia › Aluguel', 'aluguel'],
  ['Moradia › Condomínio', 'condominio'],
  ['Moradia › Manutenção', 'reforma|diarista|faxina|faxineira|eletricista|encanador'],
  ['Saúde › Farmácia', 'farmacia|drogaria|drogasil|droga raia|raia|pague menos|panvel|remedio|remedios'],
  ['Saúde › Academia', 'academia|smart fit|smartfit|bluefit|crossfit|pilates'],
  ['Saúde › Plano de saúde', 'plano de saude|unimed|hapvida|amil|sulamerica|bradesco saude'],
  ['Saúde › Consultas', 'medico|consulta|exame|exames|dentista|psicologo|terapia|hospital|otica'],
  ['Educação › Cursos', 'curso|udemy|alura|coursera|ingles|idiomas'],
  ['Educação › Livros', 'livro|livros|livraria|kindle'],
  ['Educação › Mensalidade', 'escola|faculdade|mensalidade escolar|material escolar'],
  ['Lazer › Viagens', 'viagem|hotel|pousada|airbnb|passagem|passagens|booking|latam|decolar'],
  ['Lazer › Passeios', 'cinema|show|ingresso|teatro|parque|praia|clube|balada|festa|bar'],
  ['Lazer › Jogos', 'steam|jogo|nintendo|xbox'],
  ['Cuidados pessoais', 'salao|cabelo|barbearia|barbeiro|manicure|cosmetico|perfume|boticario|natura|sephora'],
  ['Impostos e taxas', 'imposto|iptu|irpf|darf|taxa|tarifa|anuidade|multa|juros'],
  ['Investimentos', 'aporte|investimento|tesouro|cdb|acoes|fii|corretora|previdencia'],
  ['Salário', 'salario|holerite|folha de pagamento|pagamento salario|adiantamento salarial|13o|decimo terceiro|ferias'],
  ['Renda extra › Freelance', 'freela|freelance|job|projeto'],
  ['Renda extra › Vendas', 'venda|vendi|vendas'],
  ['Rendimentos', 'rendimento|rendimentos|dividendos|juros recebidos|cashback'],
  ['Reembolsos', 'reembolso|estorno|restituicao|devolucao'],
  ['Presentes › Natal', 'natal'], // por último: "passagem para Natal" continua sendo viagem
]
const escRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
const RX = KEYWORDS.map(([path, words]) => [path, new RegExp(` (${words.split('|').map(escRe).join('|')}) `)] as const)

/** Regras criadas por você: padrão "*termo*" = a descrição contém o termo. */
export const isContainsRule = (p: string) => p.length > 2 && p.startsWith('*') && p.endsWith('*')
export const containsTerm = (p: string) => norm(p.slice(1, -1))
export const containsPattern = (term: string) => `*${norm(term)}*`

/**
 * Entende frases como "Sempre que eu comprar no iFood, colocar na categoria Alimentação".
 * Devolve o termo e a categoria encontrada (ou o nome que não achou, para avisar).
 */
export function parseRuleSentence(text: string, categories: Category[]): { term: string; categoryId: string | null; categoryName: string } | null {
  const t = text.trim().replace(/[“”"]/g, '')
  const m = t.match(/(?:sempre que|quando|toda vez que)\s+(?:eu\s+)?(?:comprar|gastar|pagar|receber|aparecer|tiver|vier|for|a descri[cç][aã]o (?:tiver|contiver|for))?\s*(?:no|na|nos|nas|em|de|do|da|com|o|a)?\s+(.+?)\s*[,;]?\s+(?:colocar|coloque|categorizar|categorize|classificar|classifique|marcar|marque|p[oô]r|ponha|mandar|mande|vai)\s+(?:sempre\s+)?(?:na|no|em|como|para|pra)?\s*(?:a\s+)?(?:categoria\s+)?(.+?)[.!]?$/i)
  if (!m) return null
  const term = m[1].replace(/^(o|a|os|as)\s+/i, '').trim()
  const wanted = norm(m[2]).replace(/^(categoria|a|o)\s+/, '')
  if (!term || !wanted) return null
  const byName = (c: Category) => norm(c.name) === wanted
  const roots = categories.filter((c) => !c.parent_id)
  let cat = categories.find((c) => c.parent_id && byName(c)) ?? roots.find(byName) ?? null
  if (!cat && wanted.includes(' ')) {
    const [p, ...rest] = wanted.split(/\s*(?:›|>|\/|-)\s*|\s+/)
    const root = roots.find((c) => norm(c.name) === p)
    cat = (root && categories.find((c) => c.parent_id === root.id && norm(c.name) === rest.join(' '))) || root || null
  }
  if (!cat) cat = roots.find((c) => norm(c.name).startsWith(wanted) || wanted.startsWith(norm(c.name))) ?? null
  return { term, categoryId: cat?.id ?? null, categoryName: cat?.name ?? m[2].trim() }
}

/** Chave usada para aprender: as duas primeiras palavras, sem números. */
export const ruleKey = (desc: string) => norm(desc).replace(/\d+/g, ' ').replace(/\s+/g, ' ').trim().split(' ').slice(0, 2).join(' ')

function findByPath(cats: Category[], path: string, type: TxType) {
  const [p, s] = path.split(' › ')
  const parent = cats.find((c) => !c.parent_id && norm(c.name) === norm(p))
  if (!parent) return null
  if ((type === 'receita') !== (parent.kind === 'receita')) return null
  if (s) {
    const sub = cats.find((c) => c.parent_id === parent.id && norm(c.name) === norm(s))
    if (sub) return sub
  }
  return parent
}

export function suggestCategory(desc: string, type: TxType, data: Pick<DataSet, 'categories' | 'rules' | 'transactions'>): string | null {
  if (type === 'transferencia' || type === 'pagamento_fatura') return null
  const k = norm(desc).replace(/\(\d+\/\d+\)/g, ' ').trim()
  if (!k) return null
  const byId = new Map(data.categories.map((c) => [c.id, c]))
  const fits = (id: string) => {
    const c = byId.get(id)
    if (!c) return false
    const root = c.parent_id ? byId.get(c.parent_id) : c
    return (type === 'receita') === (root?.kind === 'receita')
  }
  // 1) suas regras ("sempre que tiver X → categoria"), da mais específica para a mais geral
  const contains = data.rules.filter((r) => isContainsRule(r.pattern) && fits(r.category_id) && ` ${k} `.includes(` ${containsTerm(r.pattern)} `))
    .sort((a, b) => containsTerm(b.pattern).length - containsTerm(a.pattern).length)[0]
  if (contains) return contains.category_id
  // 2) regras aprendidas com as suas correções
  const key = ruleKey(desc)
  const rule = data.rules.filter((r) => r.pattern === key && fits(r.category_id)).sort((a, b) => b.hits - a.hits)[0]
  if (rule) return rule.category_id
  // 2) histórico: mesma descrição
  for (let i = data.transactions.length - 1; i >= 0; i--) {
    const x = data.transactions[i]
    if (x.type === type && x.category_id && fits(x.category_id) && norm(x.description) === k) return x.category_id
  }
  // 3) nomes conhecidos (também no singular: "pizzas" → "pizza")
  const words = ` ${k} `
  const singular = ` ${k.split(' ').map((w) => (w.length > 3 ? w.replace(/s$/, '') : w)).join(' ')} `
  for (const [path, re] of RX) {
    if (!re.test(words) && !re.test(singular)) continue
    const c = findByPath(data.categories, path, type)
    if (c) return c.id
  }
  // 4) nome de uma categoria no texto
  for (const c of data.categories) {
    const cn = norm(c.name)
    if (cn.length >= 4 && words.includes(` ${cn} `) && fits(c.id)) return c.id
  }
  // 5) regra pela primeira palavra
  const first = key.split(' ')[0]
  if (first.length >= 4) {
    const r = data.rules.find((x) => x.pattern.split(' ')[0] === first && fits(x.category_id))
    if (r) return r.category_id
  }
  return null
}
