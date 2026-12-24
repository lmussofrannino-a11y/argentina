import { timingSafeEqual } from 'node:crypto'
import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { fetchMercadoPagoOrder, reconcileCheckoutOrder } from '@/lib/checkout-order-processing'
import { requiresManualPaymentReview } from '@/lib/manual-payment-review'

export const maxDuration = 30

export async function GET(request: NextRequest) {
  const secret = process.env.CRON_SECRET
  const header = Buffer.from(request.headers.get('authorization') ?? '')
  const expected = Buffer.from(`Bearer ${secret ?? ''}`)
  if (!secret || header.length !== expected.length || !timingSafeEqual(header, expected)) {
    return NextResponse.json({ error: 'No autorizado' }, { status: 401 })
  }

  // Older orders may already have been handled outside the ledger. Deliberately opt in from a known cutover.
  const configuredStart = process.env.PAYMENT_RECONCILE_FROM
  const start = new Date(configuredStart ?? '')
  if (!configuredStart?.endsWith('Z') || !Number.isFinite(start.getTime())) {
    return NextResponse.json({ error: 'Conciliación automática no configurada' }, { status: 503 })
  }

  const summary = { inspected: 0, resolved: 0, pending: 0, errors: 0 }
  try {
    const candidates = await db.paymentOrder.findMany({
      where: { status: 'pending', providerOrderId: { not: null }, createdAt: { gte: start }, updatedAt: { lte: new Date(Date.now() - 120_000) } },
      orderBy: [{ updatedAt: 'asc' }, { id: 'asc' }],
      take: 8,
      select: { id: true, providerOrderId: true, updatedAt: true },
    })
    const deadline = AbortSignal.timeout(20_000)
    for (let i = 0; i < candidates.length && !deadline.aborted; i += 4) {
      await Promise.all(candidates.slice(i, i + 4).map(async ({ id, providerOrderId, updatedAt }) => {
        if (!providerOrderId || requiresManualPaymentReview(providerOrderId, id)) return
        try {
          // Bump the retry time and let concurrent jobs claim different rows. The credit itself remains atomic.
          const claim = await db.paymentOrder.updateMany({ where: { id, status: 'pending', updatedAt }, data: { updatedAt: new Date() } })
          if (!claim.count) return
          summary.inspected++
          const remote = await fetchMercadoPagoOrder(providerOrderId, deadline)
          if (!remote || remote.id !== providerOrderId || remote.external_reference !== id) throw new Error('invalid_remote_order')
          const result = await reconcileCheckoutOrder(remote)
          if (result?.success || result?.status === 'checkout_closed') {
            summary.resolved++
            await db.paymentReconciliationIssue.updateMany({ where: { id: `orders:${providerOrderId}` }, data: { status: 'resolved' } })
          } else if (!result) summary.pending++
          else {
            summary.errors++
            console.warn('mp.reconcile.order_needs_review', { orderId: id, providerOrderId, status: result.status })
          }
        } catch {
          summary.errors++
          console.error('mp.reconcile.order_failed', { orderId: id, providerOrderId })
        }
      }))
    }
    console.info('mp.reconcile.batch_finished', summary)
    return NextResponse.json(summary, { status: summary.errors ? 503 : 200, headers: { 'Cache-Control': 'no-store' } })
  } catch {
    console.error('mp.reconcile.batch_failed')
    return NextResponse.json({ error: 'No se pudo conciliar el lote' }, { status: 503 })
  }
}
