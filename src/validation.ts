import { z } from 'zod';

export const registerSchema = z.object({
  name: z.string().min(2).max(80),
  email: z.string().email(),
  phone: z.string().min(7).max(20),
  password: z.string().min(8).max(128),
});

export const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
});

export const otpSchema = z.object({
  email: z.string().email(),
  code: z.string().length(6),
});

export const googleSchema = z.object({
  idToken: z.string().min(10),
});

export const cartAddSchema = z.object({
  productId: z.string().min(1),
  weight: z.string().min(1).max(20),
  qty: z.number().int().min(1).max(99).default(1),
});

export const cartUpdateSchema = z.object({
  qty: z.number().int().min(0).max(99),
});

export const wishlistSchema = z.object({
  productId: z.string().min(1),
});

export const addressSchema = z.object({
  firstName: z.string().min(1),
  lastName: z.string().optional().default(''),
  email: z.string().email(),
  address: z.string().min(3),
  city: z.string().min(1),
  state: z.string().min(1),
  pin: z.string().min(4).max(10),
});

export const createOrderSchema = z.object({
  address: addressSchema,
  promoCode: z.string().max(32).optional(),
});

export const verifyPaymentSchema = z.object({
  orderId: z.string().min(1), // our DB order id
  razorpayOrderId: z.string().min(1),
  razorpayPaymentId: z.string().min(1),
  razorpaySignature: z.string().min(1),
});
