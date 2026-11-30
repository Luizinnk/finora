import type { CatKind } from './types'

// Mesmas categorias que o banco cria para cada novo usuário (private.seed_categories).
export const DEFAULT_CATEGORIES: [string, CatKind, string, string[]][] = [
  ['Moradia', 'essencial', 'home', ['Aluguel', 'Condomínio', 'Manutenção']],
  ['Contas da casa', 'essencial', 'plug', ['Luz', 'Água', 'Internet', 'Gás', 'Celular']],
  ['Mercado', 'essencial', 'shopping-cart', []],
  ['Transporte', 'essencial', 'car', ['Combustível', 'Aplicativos', 'Transporte público', 'Manutenção do carro']],
  ['Saúde', 'essencial', 'heart-pulse', ['Farmácia', 'Consultas', 'Plano de saúde', 'Academia']],
  ['Educação', 'essencial', 'graduation-cap', ['Cursos', 'Livros', 'Mensalidade']],
  ['Trabalho', 'essencial', 'briefcase', []],
  ['Impostos e taxas', 'essencial', 'receipt', []],
  ['Dívidas', 'essencial', 'landmark', ['Empréstimo', 'Financiamento', 'Acordos']],
  ['Alimentação', 'estilo', 'utensils', ['Restaurantes', 'Delivery', 'Café e lanches']],
  ['Lazer', 'estilo', 'party-popper', ['Passeios', 'Viagens', 'Jogos']],
  ['Assinaturas', 'estilo', 'repeat', []],
  ['Compras', 'estilo', 'shopping-bag', ['Roupas', 'Eletrônicos', 'Casa']],
  ['Presentes', 'estilo', 'gift', ['Natal', 'Aniversários', 'Datas comemorativas']],
  ['Cuidados pessoais', 'estilo', 'sparkles', []],
  ['Outros', 'estilo', 'circle-dashed', []],
  ['Investimentos', 'investimento', 'trending-up', []],
  ['Salário', 'receita', 'wallet', []],
  ['Renda extra', 'receita', 'briefcase', ['Freelance', 'Vendas']],
  ['Rendimentos', 'receita', 'piggy-bank', []],
  ['Reembolsos', 'receita', 'undo-2', []],
  ['Outras receitas', 'receita', 'plus', []],
]

export const DEFAULT_NOTIFY = { bills: true, budget: true, subscriptions: true, projection: true, goals: true, reports: true }
