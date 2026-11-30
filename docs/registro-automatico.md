# Registro automático — API e requisitos do app Android complementar

O FINORA recebe movimentações capturadas no celular por um endereço seguro no servidor
(função `registro-automatico` no Supabase). Hoje ele já funciona com o **Atalho do iPhone**
(automação "Transação" da Carteira). O **app Android complementar ainda não foi construído**:
este documento descreve o que ele precisa fazer.

> Por que não há app Android pronto: este projeto não tem o ambiente Android (SDK/Gradle) nem
> aparelhos para validar as notificações reais de cada banco. A parte do servidor, o leitor de
> notificações (com testes) e a conciliação já estão prontos para ele.

## 1. Endereço (API)

`POST https://gxildxfyiawegjqesdyq.supabase.co/functions/v1/registro-automatico`

- Cabeçalho: `Authorization: Bearer fin_...` — código do aparelho criado em
  **Minhas contas › Registro automático e bancos › Adicionar aparelho**. O código aparece uma vez;
  no banco fica só o hash (SHA-256). Pode ser pausado ou apagado a qualquer momento.
- Corpo (JSON): um evento, ou `{ "events": [ ... ] }` com até 25 (fila offline).

### Campos de um evento

| Campo | Uso |
|---|---|
| `id` | Identificador único do evento no aparelho (ex.: `packageName + postTime + hash`). Reenvios com o mesmo `id` nunca duplicam. |
| `app` | Pacote Android do banco (ex.: `com.nu.production`). |
| `text` | Texto da notificação. É lido no servidor e **descartado** (não é gravado). Prefira mandar os campos já extraídos no aparelho. |
| `amount`, `direction` (`entrada`/`saida`), `method` (`pix`, `credito`, `debito`, `boleto`, `transferencia`, `outro`), `merchant`, `card`, `installments`, `status` (`confirmada`, `recusada`, `agendada`, `pendente`), `occurred_at` (ISO 8601) | Dados já extraídos no aparelho (processamento local, recomendado). |

### Respostas

`{ "ok": true, "resultados": [{ "outcome": "criada" | "revisao" | "duplicada" | "ignorada" | "erro", "tx_id"?, "detail"? }] }`

- `401` código inválido ou aparelho removido · `423` aparelho pausado · `429` mais de 300 eventos em 24 h.
- Só `confirmada` vira movimentação. Recusadas, agendamentos e pendências são ignorados.
- Códigos, senhas e mensagens são descartados sem leitura.
- A mesma movimentação vinda de outra fonte (você anotou, extrato importado) não é criada de novo.
- Sem categoria ou sem conta correspondente → entra com **"Precisa da sua atenção"**.

## 2. Requisitos do app Android (Kotlin)

1. `NotificationListenerService` com **autorização explícita** do usuário (tela do sistema
   "Acesso a notificações") e explicação clara antes de pedir.
2. Tela para **escolher os apps de banco** monitorados (lista de pacotes em `src/lib/notify-parser.ts`).
   Notificações de qualquer outro app são descartadas na hora, sem ler o conteúdo.
3. **Processamento local**: portar as regras de `src/lib/notify-parser.ts` (há testes em
   `src/lib/__tests__/automacao.test.ts`) e enviar só os campos extraídos, nunca o texto bruto
   de apps não selecionados. Descartar códigos, senhas e mensagens privadas.
4. **Fila offline** (Room/DataStore): guardar eventos sem internet e reenviar com `WorkManager`
   (restrição de rede, backoff exponencial). O `id` estável garante que reenvios não dupliquem.
5. Guardar o código do aparelho no **Android Keystore / EncryptedSharedPreferences**.
6. Tela de status: último envio, pendentes na fila, botão pausar.
7. **Validar banco a banco** com notificações reais antes de marcar como compatível
   (os formatos de Nubank, Inter, Itaú, BB, Bradesco, Santander, Caixa, PicPay, Mercado Pago e
   C6 ainda **não foram validados**).
8. Aviso permanente: a captura por notificações pode não pegar todas as movimentações; conciliar
   com o extrato (Meu extrato › Importar junta o que for igual).

## 3. Atalho do iPhone (já funciona)

Atalhos › Automação › Nova automação › **Transação** (Carteira) › Executar imediatamente ›
ação **Obter conteúdo do URL** (POST) com o cabeçalho `Authorization: Bearer <código>` e
corpo JSON `amount` = Valor, `merchant` = Comerciante, `card` = Cartão ou passe.
Cobre compras feitas com Apple Pay. O iOS não permite que apps leiam notificações de outros apps.

## 4. Open Finance (preparado, não ativo)

Depende de contratar um provedor autorizado (Pluggy, Belvo…). A tabela `bank_connections` e a tela
"Conectar meus bancos" já existem; a integração deve rodar só no servidor (credenciais em segredos
do Supabase), com consentimento no app do banco, sincronização periódica e desconexão.
Nada é exibido como conectado sem uma conexão real ativa.
