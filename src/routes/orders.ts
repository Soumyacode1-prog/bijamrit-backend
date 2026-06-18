import { Router } from 'express';
import { prisma } from '../prisma';
import { requireAuth } from '../middleware/auth';
import { asyncHandler, HttpError } from '../middleware/error';
import { createOrderSchema, verifyPaymentSchema } from '../validation';
import { unitPrice, computeTotals } from '../lib/pricing';
import { createRazorpayOrder, verifyPaymentSignature } from '../lib/razorpay';
import { sendOrderConfirmation } from '../lib/email';
import { env } from '../env';

const router = Router();
router.use(requireAuth); // ← placing/viewing orders requires login (your requirement)

/* ---------------- create order + Razorpay order ---------------- */
router.post(
  '/',
  asyncHandler(async (req, res) => {
    const { address, promoCode } = createOrderSchema.parse(req.body);

    const cart = await prisma.cartItem.findMany({
      where: { userId: req.userId },
      include: { product: true },
    });
    if (cart.length === 0) throw new HttpError(400, 'Your cart is empty');

    // recompute everything server-side — never trust client prices
    const lines = cart.map((c) => ({
      productId: c.productId,
      name: c.product.name,
      weight: c.weight,
      unitPrice: unitPrice(c.product, c.weight),
      qty: c.qty,
    }));
    const subtotal = lines.reduce((s, l) => s + l.unitPrice * l.qty, 0);
    const totals = computeTotals(subtotal, promoCode);

    const order = await prisma.order.create({
      data: {
        userId: req.userId!,
        status: 'CREATED',
        subtotal: totals.subtotal,
        discount: totals.discount,
        shipping: totals.shipping,
        total: totals.total,
        promoCode: totals.promoApplied,
        address,
        items: { create: lines },
      },
    });

    const rzpOrder = await createRazorpayOrder(totals.total, order.id);
    await prisma.order.update({ where: { id: order.id }, data: { razorpayOrderId: rzpOrder.id } });

    res.status(201).json({
      orderId: order.id,
      amount: totals.total,
      currency: 'INR',
      razorpayOrderId: rzpOrder.id,
      razorpayKeyId: env.razorpayKeyId,
      totals,
    });
  })
);

/* ---------------- verify payment (checkout callback) ---------------- */
router.post(
  '/verify',
  asyncHandler(async (req, res) => {
    const { orderId, razorpayOrderId, razorpayPaymentId, razorpaySignature } = verifyPaymentSchema.parse(req.body);

    const order = await prisma.order.findFirst({
      where: { id: orderId, userId: req.userId },
      include: { items: true, user: true },
    });
    if (!order) throw new HttpError(404, 'Order not found');
    if (order.razorpayOrderId !== razorpayOrderId) throw new HttpError(400, 'Order mismatch');

    const valid = verifyPaymentSignature(razorpayOrderId, razorpayPaymentId, razorpaySignature);
    if (!valid) {
      await prisma.order.update({ where: { id: order.id }, data: { status: 'FAILED' } });
      throw new HttpError(400, 'Payment verification failed');
    }

    await markPaid(order.id, razorpayPaymentId, razorpaySignature);
    res.json({ ok: true, orderId: order.id, status: 'PAID' });
  })
);

/* ---------------- order history ---------------- */
router.get(
  '/',
  asyncHandler(async (req, res) => {
    const orders = await prisma.order.findMany({
      where: { userId: req.userId },
      include: { items: true },
      orderBy: { createdAt: 'desc' },
    });
    res.json({ orders });
  })
);

router.get(
  '/:id',
  asyncHandler(async (req, res) => {
    const order = await prisma.order.findFirst({
      where: { id: req.params.id, userId: req.userId },
      include: { items: true, payment: true },
    });
    if (!order) throw new HttpError(404, 'Order not found');
    res.json({ order });
  })
);

/**
 * Idempotently mark an order paid, clear the cart, and email the customer.
 * Safe to call from both /verify and the webhook — it no-ops if already paid.
 */
export async function markPaid(orderId: string, paymentId: string, signature?: string): Promise<void> {
  const order = await prisma.order.findUnique({
    where: { id: orderId },
    include: { items: true, user: true },
  });
  if (!order || order.status === 'PAID') return; // idempotent

  await prisma.$transaction([
    prisma.order.update({ where: { id: order.id }, data: { status: 'PAID' } }),
    prisma.payment.upsert({
      where: { orderId: order.id },
      update: { razorpayPaymentId: paymentId, razorpaySignature: signature, status: 'captured' },
      create: {
        orderId: order.id,
        razorpayPaymentId: paymentId,
        razorpaySignature: signature,
        status: 'captured',
        amount: order.total,
      },
    }),
    prisma.cartItem.deleteMany({ where: { userId: order.userId } }),
  ]);

  try {
    await sendOrderConfirmation(order.user.email, order.user.name, {
      orderId: order.id,
      items: order.items.map((i) => ({ name: i.name, weight: i.weight, qty: i.qty, unitPrice: i.unitPrice })),
      subtotal: order.subtotal,
      discount: order.discount,
      shipping: order.shipping,
      total: order.total,
      address: order.address as Record<string, unknown>,
    });
  } catch (e) {
    console.error('order email failed (order still paid):', e);
  }
}

export default router;
