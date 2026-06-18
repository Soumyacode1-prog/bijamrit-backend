import { Router, raw } from 'express';
import { prisma } from '../prisma';
import { verifyWebhookSignature } from '../lib/razorpay';
import { markPaid } from './orders';

const router = Router();

/**
 * Razorpay webhook — the authoritative source of truth for payment status.
 * Uses the RAW body for signature verification, so it is mounted with
 * express.raw() (NOT the global json parser). Always returns 200 quickly.
 */
router.post('/razorpay', raw({ type: '*/*' }), async (req, res) => {
  const signature = req.headers['x-razorpay-signature'] as string | undefined;
  const rawBody = req.body as Buffer;

  if (!signature || !verifyWebhookSignature(rawBody, signature)) {
    res.status(400).json({ error: 'invalid signature' });
    return;
  }

  let event: any;
  try {
    event = JSON.parse(rawBody.toString('utf8'));
  } catch {
    res.status(400).json({ error: 'bad payload' });
    return;
  }

  try {
    if (event.event === 'payment.captured' || event.event === 'order.paid') {
      const entity = event.payload?.payment?.entity || event.payload?.order?.entity;
      const razorpayOrderId = entity?.order_id || event.payload?.order?.entity?.id;
      const paymentId = event.payload?.payment?.entity?.id || 'webhook';
      if (razorpayOrderId) {
        const order = await prisma.order.findUnique({ where: { razorpayOrderId } });
        if (order) await markPaid(order.id, paymentId);
      }
    }
  } catch (e) {
    console.error('webhook processing error:', e);
    // still 200 so Razorpay doesn't hammer retries forever; we logged it
  }

  res.json({ received: true });
});

export default router;
