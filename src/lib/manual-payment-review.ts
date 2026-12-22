// This order was resolved outside the automatic ledger. Until its adjustment
// is recorded against the order, neither an approval nor a reversal may touch the balance.
const MANUALLY_HANDLED_ORDER = 'ORD01MADXGY5JZJ14CYVCTQ8DT5PQ'
const MANUALLY_HANDLED_REFERENCE = '361405c27f812df7635bbc085b392a17e19ba79a7003d900b83a156abdb7c816'

export function requiresManualPaymentReview(providerOrderId?: string | null, localOrderId?: string | null) {
  return providerOrderId === MANUALLY_HANDLED_ORDER || localOrderId === MANUALLY_HANDLED_REFERENCE
}

export const manualPaymentReviewResult = {
  success: false,
  alreadyProcessed: false,
  status: 'manual_review',
  message: 'Esta orden se gestionó manualmente. Consultá a soporte si necesitás revisar el saldo.',
} as const
