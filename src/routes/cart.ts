import { Router } from 'express';
import { prisma } from '../prisma';
import { requireAuth } from '../middleware/auth';
import { asyncHandler, HttpError } from '../middleware/error';
import { cartAddSchema, cartUpdateSchema } from '../validation';
import { unitPrice, computeTotals } from '../lib/pricing';

const router = Router();
router.use(requireAuth); // cart is per-user → login required

async function cartPayload(userId: string, promoCode?: string) {
  const items = await prisma.cartItem.findMany({
    where: { userId },
    include: { product: true },
    orderBy: { createdAt: 'asc' },
  });
  const lines = items.map((i) => {
    const price = unitPrice(i.product, i.weight);
    return {
      id: i.id,
      productId: i.productId,
      slug: i.product.slug,
      name: i.product.name,
      image: i.product.image,
      weight: i.weight,
      unitPrice: price,
      qty: i.qty,
      lineTotal: price * i.qty,
    };
  });
  const subtotal = lines.reduce((s, l) => s + l.lineTotal, 0);
  return { items: lines, totals: computeTotals(subtotal, promoCode) };
}

router.get(
  '/',
  asyncHandler(async (req, res) => {
    res.json(await cartPayload(req.userId!, req.query.promo as string | undefined));
  })
);

router.post(
  '/',
  asyncHandler(async (req, res) => {
    const { productId, weight, qty } = cartAddSchema.parse(req.body);
    const product = await prisma.product.findUnique({ where: { id: productId } });
    if (!product || !product.active) throw new HttpError(404, 'Product not available');

    await prisma.cartItem.upsert({
      where: { userId_productId_weight: { userId: req.userId!, productId, weight } },
      update: { qty: { increment: qty } },
      create: { userId: req.userId!, productId, weight, qty },
    });
    res.status(201).json(await cartPayload(req.userId!));
  })
);

router.patch(
  '/:id',
  asyncHandler(async (req, res) => {
    const { qty } = cartUpdateSchema.parse(req.body);
    const item = await prisma.cartItem.findFirst({ where: { id: req.params.id, userId: req.userId } });
    if (!item) throw new HttpError(404, 'Cart item not found');
    if (qty === 0) await prisma.cartItem.delete({ where: { id: item.id } });
    else await prisma.cartItem.update({ where: { id: item.id }, data: { qty } });
    res.json(await cartPayload(req.userId!));
  })
);

router.delete(
  '/:id',
  asyncHandler(async (req, res) => {
    await prisma.cartItem.deleteMany({ where: { id: req.params.id, userId: req.userId } });
    res.json(await cartPayload(req.userId!));
  })
);

// Merge a guest cart (from localStorage) on login.
router.post(
  '/merge',
  asyncHandler(async (req, res) => {
    const items = Array.isArray(req.body?.items) ? req.body.items : [];
    for (const it of items) {
      if (!it?.productId || !it?.weight) continue;
      const product = await prisma.product.findUnique({ where: { id: it.productId } });
      if (!product) continue;
      const qty = Math.min(99, Math.max(1, parseInt(it.qty, 10) || 1));
      await prisma.cartItem.upsert({
        where: { userId_productId_weight: { userId: req.userId!, productId: it.productId, weight: it.weight } },
        update: { qty: { increment: qty } },
        create: { userId: req.userId!, productId: it.productId, weight: it.weight, qty },
      });
    }
    res.json(await cartPayload(req.userId!));
  })
);

export default router;
export { cartPayload };
