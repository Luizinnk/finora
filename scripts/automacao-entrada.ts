// Entrada do pacote usado pela função "registro-automatico" (mesmo leitor e conciliação do app).
// Gere de novo com `npm run automacao` sempre que mudar o leitor, a conciliação ou a categorização.
export { parseNotification, fingerprintKey, describe, bankFrom } from '../src/lib/notify-parser'
export { findMatch } from '../src/lib/reconcile'
export { suggestCategory } from '../src/lib/categorize'
export { invoiceMonthFor } from '../src/lib/finance'
