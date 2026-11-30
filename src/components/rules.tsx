// Depois que você troca a categoria, oferece transformar isso em regra para as próximas.
import { toast } from 'sonner'
import { fail, useStore } from '@/lib/store'
import { containsPattern, containsTerm, isContainsRule } from '@/lib/categorize'
import { catIndex, catLabel } from '@/lib/finance'
import { norm } from '@/lib/format'
import type { Tx } from '@/lib/types'

const STOP = new Set(['pix', 'enviado', 'recebido', 'para', 'compra', 'pagamento', 'pagto', 'pgto', 'transferencia', 'de', 'do', 'da', 'no', 'na', 'em', 'com', 'cartao', 'debito', 'credito'])
/** Palavra que identifica o estabelecimento: "IFOOD *RESTAURANTE" → "ifood". */
export const keyTerm = (desc: string) => norm(desc).replace(/\d+/g, ' ').split(' ').find((w) => w.length > 2 && !STOP.has(w)) ?? ''

export function useRuleOffer() {
  const { data, repo, reload, updateManyTx } = useStore()
  return (tx: Tx, categoryId: string) => {
    if (!data || !repo) return
    const term = keyTerm(tx.description)
    if (!term) return
    const pattern = containsPattern(term)
    if (data.rules.some((r) => r.pattern === pattern && r.category_id === categoryId)) return
    const name = catLabel(categoryId, catIndex(data.categories))
    toast(`Sempre que aparecer “${term}”, colocar em ${name}?`, {
      duration: 9000,
      action: {
        label: 'Sim, sempre',
        onClick: async () => {
          try {
            await repo.upsertRule(pattern, categoryId, 5)
            await reload()
            const idx = catIndex(data.categories)
            const inside = (c: string | null) => c === categoryId || (!!c && idx.byId.get(c)?.parent_id === categoryId)
            const similar = data.transactions.filter((x) => x.id !== tx.id && (x.type === 'despesa' || x.type === 'receita') && !inside(x.category_id) && ` ${norm(x.description)} `.includes(` ${term} `))
            toast.success(`Regra criada: “${term}” → ${name}.`, similar.length ? {
              duration: 9000,
              action: { label: `Aplicar às ${similar.length} anteriores`, onClick: () => updateManyTx(similar.map((x) => x.id), { category_id: categoryId, needs_review: false }).then(() => toast.success('Pronto, atualizadas.')).catch(fail) },
            } : undefined)
          } catch (e) { fail(e) }
        },
      },
    })
  }
}

export const ruleText = (pattern: string) => (isContainsRule(pattern) ? `a descrição tiver “${containsTerm(pattern)}”` : `começar com “${pattern}”`)
