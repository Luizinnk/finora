# FINORA — gestão financeira pessoal

Um assistente financeiro pessoal: menos planilha, mais clareza.
Funciona no computador e no celular (PWA instalável), com login, banco de dados na nuvem e dados isolados por usuário.

**Publicado em:** https://luizinnk.github.io/finora/

## Como o FINORA é organizado

Seis áreas, com linguagem simples e um botão fixo **Adicionar movimentação** (texto, voz ou formulário):

1. **Início** — responde na hora: quanto dinheiro eu tenho, quanto entrou e saiu no mês, quanto falta pagar, quanto posso gastar e quanto consegui guardar. Mostra “O que preciso saber hoje?”, as contas, um gráfico discreto, as últimas movimentações e os próximos pagamentos. Botão de ocultar valores no topo.
2. **Meu extrato** — tabela inteligente (no celular vira lista):
   - colunas à escolha (data, horário, tipo, categoria, subcategoria, banco, forma de pagamento, valor, parcelamento, vencimento, situação, origem, observações, comprovante);
   - pesquisa, filtros (período, banco, categoria, forma, situação, origem, valores, entradas/saídas, para revisar, repetidas), ordenação por coluna e agrupamento (dia, semana, mês, categoria);
   - edição direto na tabela, seleção múltipla com troca de categoria em massa, exportação (Excel, CSV, PDF) e resumo do filtro;
   - histórico de alterações de cada movimentação, comprovante anexado e “Excluídas” para desfazer exclusões (30 dias).
3. **Minhas contas** — bancos, carteiras, dinheiro e cartões (limite, fatura atual, próximas, parcelas, comprometido). Inclui **Registro automático e bancos** com o status de cada automação.
4. **Planejamento** — **prevenção** (próximos 60 dias: quando pode faltar dinheiro, contas que dependem de entrada não confirmada, atrasos, limite do cartão, orçamento que vai estourar, conta que sumiu, dados desatualizados, com o que fazer e a simulação “e se eu gastar?”), quanto posso gastar, contas a pagar e receber (preciso pagar, tenho para receber, já paguei, já recebi, está atrasado, calendário, contas que se repetem), gastos programados, metas, orçamentos, **dívidas**, assinaturas e investimentos.
5. **Relatórios** — entrou e saiu, resultado, maiores gastos, gastos por categoria (toque para ver as movimentações), contas futuras, tudo o que você tem, saúde financeira e oportunidades de economia.
6. **Configurações** — perfil, tema, notificações (lembretes com o app fechado), categorias, **regras automáticas** em linguagem simples, integrações e privacidade (LGPD).

Também: **Precisa da sua atenção** (só exceções: sem categoria, possíveis repetidas, contas pagas a conciliar, transferências entre suas contas, gastos fora do padrão, atrasos, registros automáticos para revisar) e o **assistente** em todas as telas.

## Registro automático e conciliação

- **iPhone:** um Atalho (automação “Transação” da Carteira) envia cada compra com Apple Pay para o FINORA.
- **Android:** app complementar ainda **não construído**; servidor, leitor de notificações e requisitos estão prontos em [docs/registro-automatico.md](docs/registro-automatico.md).
- Endereço `registro-automatico` (Supabase): código por aparelho (só o hash fica guardado), pausa/remoção, limite diário, fila offline sem duplicar (chave por evento), texto da notificação descartado.
- Compras recusadas, agendamentos e pendências não contam. Códigos e senhas são descartados.
- **Conciliação:** a mesma movimentação vinda de fontes diferentes conta uma vez só. Ao importar o extrato, o que já veio por notificação ou foi anotado é **confirmado**, não duplicado. Pagamentos que batem com contas a pagar são sugeridos para conciliar.
- A captura automática pode não pegar tudo: confira com o extrato do banco.

## Testes

```bash
npm test
```

Cobrem saldos, transferências (não são gasto nem ganho), pagamento de fatura (sem contar duas vezes), parcelamentos, estornos, duplicadas, conciliação entre fontes, leitor de notificações (recusadas, agendadas, códigos), sincronização sem duplicar, regras automáticas, central de revisão, dívidas e o assistente.

## O que ainda não está ativo

Esses itens dependem de contratação ou configuração externa, e nada é simulado:

| Recurso | O que falta |
|---|---|
| Open Finance (sincronizar bancos) | Contratar um provedor autorizado (ex.: Pluggy, Belvo) e guardar as credenciais no servidor |
| IA generativa (respostas livres, leitura de comprovantes) | Chave de API guardada em um segredo do Supabase (Edge Function) |
| Relatórios por e-mail | Um provedor de e-mail próprio (SMTP) |
| Cotações de investimentos | Fonte de dados confiável integrada |
| App Android complementar (notificações) | Construir e validar banco a banco: ver docs/registro-automatico.md |
| Leitura de e-mails de confirmação do banco | Autorização de acesso ao e-mail (Gmail/Outlook) e processamento no servidor; ainda não implementado |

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
