import { Router } from 'express';
import { prisma } from '../prisma';
import { requireAuth } from '../middleware/auth';
import { asyncHandler } from '../middleware/error';
import { wishlistSchema } from '../validation';

const router = Router();
router.use(requireAuth);

async function payload(userId: string) {
  const items = await prisma.wishlistItem.findMany({
    where: { userId },
    include: { product: true },
    orderBy: { createdAt: 'desc' },
  });
  return { items: items.map((i) => ({ id: i.id, product: i.product })) };
}

router.get(
  '/',
  asyncHandler(async (req, res) => {
    res.json(await payload(req.userId!));
  })
);

router.post(
  '/',
  asyncHandler(async (req, res) => {
    const { productId } = wishlistSchema.parse(req.body);
    await prisma.wishlistItem.upsert({
      where: { userId_productId: { userId: req.userId!, productId } },
      update: {},
      create: { userId: req.userId!, productId },
    });
    res.status(201).json(await payload(req.userId!));
  })
);

router.delete(
  '/:productId',
  asyncHandler(async (req, res) => {
    await prisma.wishlistItem.deleteMany({ where: { userId: req.userId, productId: req.params.productId } });
    res.json(await payload(req.userId!));
  })
);

export default router;
