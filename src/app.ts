import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
import cookieParser from 'cookie-parser';
import { env } from './env';
import { apiLimiter } from './middleware/rateLimit';
import { notFound, errorHandler } from './middleware/error';

import authRoutes from './routes/auth';
import productRoutes from './routes/products';
import cartRoutes from './routes/cart';
import wishlistRoutes from './routes/wishlist';
import orderRoutes from './routes/orders';
import webhookRoutes from './routes/webhook';

export function createApp() {
  const app = express();

  app.set('trust proxy', 1); // correct req.ip + Secure cookies behind Render/Railway proxy
  app.use(helmet());
  app.use(
    cors({
      origin: env.clientOrigins,
      credentials: true,
    })
  );
  app.use(cookieParser());

  // Webhook needs the RAW body for signature verification → mount BEFORE json parser.
  app.use('/webhook', webhookRoutes);

  // JSON parser for everything else.
  app.use(express.json({ limit: '1mb' }));
  app.use(apiLimiter);

  app.get('/health', (_req, res) => res.json({ ok: true, service: 'bijamrit-api' }));

  app.use('/auth', authRoutes);
  app.use('/products', productRoutes);
  app.use('/cart', cartRoutes);
  app.use('/wishlist', wishlistRoutes);
  app.use('/orders', orderRoutes);

  app.use(notFound);
  app.use(errorHandler);

  return app;
}
