# FINORA — gestão financeira pessoal

Um assistente financeiro pessoal: menos planilha, mais clareza.
Funciona no computador e no celular (PWA instalável), com login, banco de dados na nuvem e dados isolados por usuário.

**Publicado em:** https://luizinnk.github.io/finora/

## Funcionalidades (Fase 1)

- **Visão geral:**
  - saldo disponível, receitas e despesas do mês (com comparação ao mês anterior);
  - patrimônio líquido, total investido, faturas pendentes, dinheiro comprometido e projeção até o fim do mês;
  - saúde financeira, resumo inteligente e próximos vencimentos;
  - gráficos de categorias, patrimônio e receitas × despesas.
- **Ocultar valores** com um toque (ícone de olho).
- **Movimentações:**
  - cadastro, edição e exclusão, com categoria/subcategoria, conta ou cartão, forma de pagamento, situação, parcelas e recorrência;
  - busca e filtros avançados;
  - detecção de possíveis duplicadas.
- **Lançamento em linguagem natural:** "Gastei R$ 35 no Uber hoje", "Comprei um notebook de R$ 3.000 em 10 parcelas". Sempre com confirmação.
- **Categorização automática** que aprende com as suas correções.
- **Importação** de extratos CSV e OFX, faturas de cartão em CSV e backup do tabgasto, com prévia e detecção de duplicadas.
- **Contas e carteiras:** pessoais e profissionais. Transferências entre contas próprias não contam como receita nem despesa.
- **Cartões:**
  - limite, fatura atual, próximas faturas, parcelas e histórico;
  - pagamento de fatura sem contar a despesa duas vezes;
  - simulador de compra parcelada.
- **Quanto posso gastar:** valor por dia, semana e mês. Considera saldo, contas, faturas, metas, reserva e margem de segurança, separando receitas confirmadas de previstas.
- **Orçamentos:** limite por categoria, 50/30/20 ou percentuais próprios, planejado × realizado, sugestões automáticas e alerta em 80%.
- **Metas:** com reserva virtual de dinheiro e contribuição mensal sugerida.
- **Gastos programados:** despesas futuras de uma vez só (ex.: presente do afilhado no Natal, IPVA, viagem), com atalhos de datas comemorativas, quanto guardar por mês e lembrete 7 dias antes, na véspera e no dia.
- **Assinaturas e recorrentes:** detecção automática, reajustes e simulação de cancelamento. O FINORA nunca cancela nada sozinho.
- **Investimentos:** distribuição, aportes e simulador de juros compostos (projeção, não resultado real).
- **Calendário financeiro** e **relatórios** semanais, mensais e anuais (PDF, Excel e CSV).
- **Lembretes no aparelho, mesmo com o app fechado** (push), todo dia às 9h de Brasília:
  - contas e faturas: 3 dias antes, na véspera, no dia e quando atrasam;
  - orçamento em 80% ou estourado, assinatura mais cara, saldo projetado negativo, meta quase atingida e relatório do mês;
  - cada tipo pode ser ligado ou desligado em Configurações › Notificações. No iPhone, exige o FINORA instalado na tela de início (iOS 16.4+).
- **Instalação no iPhone** por perfil (`public/FINORA.mobileconfig`, gerado com `npm run perfil`) ou por Compartilhar › Adicionar à Tela de Início.
- **Assistente:** responde com os seus dados reais e mostra as premissas, sem inventar. Exemplos:
  - "Quanto posso gastar hoje?"
  - "Posso comprar um celular de R$ 2.000?"
  - "Como economizar R$ 500 por mês?"
- **Configuração inicial guiada** e **modo demonstração** separado dos dados reais.
- **LGPD:** exportar todos os dados, apagar tudo e excluir a conta.

## O que ainda não está ativo

Esses itens dependem de contratação ou configuração externa, e nada é simulado:

| Recurso | O que falta |
|---|---|
| Open Finance (sincronizar bancos) | Contratar um provedor autorizado (ex.: Pluggy, Belvo) e guardar as credenciais no servidor |
| IA generativa (respostas livres, leitura de comprovantes) | Chave de API guardada em um segredo do Supabase (Edge Function) |
| Relatórios por e-mail | Um provedor de e-mail próprio (SMTP) |
| Cotações de investimentos | Fonte de dados confiável integrada |
| Dívidas e financiamentos | Próxima etapa (tabela e telas próprias) |

## Tecnologia

React 19, TypeScript, Vite, Tailwind CSS 4, shadcn/ui (Base UI), Lucide, Recharts, Supabase (PostgreSQL, Auth, Row Level Security) e PWA.

- **Segurança:**
  - todas as tabelas têm **Row Level Security**: cada usuário só acessa as próprias linhas;
  - chaves estrangeiras compostas `(id, user_id)` impedem ligar registros de pessoas diferentes;
  - o app usa só a chave *publishable* do Supabase, feita para o navegador e limitada pelas regras de segurança. Chaves secretas nunca ficam no app;
  - o FINORA nunca pede a senha do banco do usuário.
- **Contabilização:**
  - compra no cartão é despesa na data da compra;
  - o pagamento da fatura é um "pagamento_fatura", que sai da conta e abate a fatura sem virar despesa;
  - transferências entre contas próprias são neutras;
  - situação de cada movimentação: `pago`, `pendente` (confirmado) ou `previsto` (estimativa).

## Lembretes (servidor)

- `supabase/functions/lembretes`: função que calcula os avisos com as mesmas regras do app e envia o push.
  - As regras vêm de `src/lib/alerts.ts`. Depois de mudar essas regras, rode `npm run lembretes` e publique a função de novo.
- Agendamento: `pg_cron` chama a função todo dia às 12h UTC (9h em Brasília).
- Segurança:
  - a chave privada do push e o segredo do agendador ficam no **Vault** do Supabase;
  - a função só aceita o agendador (segredo) ou o próprio usuário logado (para o teste).
- Tabelas: `push_subscriptions` (aparelhos) e `push_log` (o que já foi avisado, para não repetir).

## Rodar localmente

```bash
npm install
```

```bash
npm run dev
```

## Publicar

```bash
npm run deploy
```

Compila e envia a pasta `dist` para a branch `gh-pages`.

## Configuração do Supabase (uma vez, no painel)

Projeto: `finora` (região São Paulo).

1. **Authentication → URL Configuration:**
   - em **Site URL**, coloque `https://luizinnk.github.io/finora/`;
   - em **Redirect URLs**, adicione o mesmo endereço.

   Assim os links de confirmação e de nova senha abrem o app.
2. (Opcional) Depois de criar a sua conta, desligue novos cadastros em **Authentication → Sign In / Providers → Allow new users to sign up**, se o app for só seu.
3. O envio de e-mails padrão do Supabase tem limite baixo e só entrega para membros da organização. Para outras pessoas usarem, configure um SMTP próprio em **Authentication → Emails**.
