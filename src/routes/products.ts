import { Router } from 'express';
import { prisma } from '../prisma';
import { asyncHandler, HttpError } from '../middleware/error';

const router = Router();

// Public — anyone can browse without logging in.
router.get(
  '/',
  asyncHandler(async (req, res) => {
    const { category, q } = req.query as { category?: string; q?: string };
    const products = await prisma.product.findMany({
      where: {
        active: true,
        ...(category ? { category } : {}),
        ...(q ? { name: { contains: q, mode: 'insensitive' } } : {}),
      },
      orderBy: { createdAt: 'asc' },
    });
    res.json({ products });
  })
);

router.get(
  '/:slug',
  asyncHandler(async (req, res) => {
    const product = await prisma.product.findUnique({ where: { slug: req.params.slug } });
    if (!product || !product.active) throw new HttpError(404, 'Product not found');
    res.json({ product });
  })
);

export default router;
