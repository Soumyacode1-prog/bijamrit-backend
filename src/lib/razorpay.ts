import crypto from 'crypto';
import Razorpay from 'razorpay';
import { env } from '../env';

let client: Razorpay | null = null;

export function razorpay(): Razorpay {
  if (!env.razorpayKeyId || !env.razorpayKeySecret) {
    throw new Error('Razorpay keys not configured');
  }
  if (!client) {
    client = new Razorpay({ key_id: env.razorpayKeyId, key_secret: env.razorpayKeySecret });
  }
  return client;
}

/** Create a Razorpay order. amount is in rupees; Razorpay wants paise. */
export async function createRazorpayOrder(amountRupees: number, receipt: string) {
  return razorpay().orders.create({
    amount: amountRupees * 100,
    currency: 'INR',
    receipt,
  });
}

/** Verify the checkout callback signature: HMAC_SHA256(order_id|payment_id, key_secret). */
export function verifyPaymentSignature(orderId: string, paymentId: string, signature: string): boolean {
  const expected = crypto
    .createHmac('sha256', env.razorpayKeySecret)
    .update(`${orderId}|${paymentId}`)
    .digest('hex');
  return timingSafeEqual(expected, signature);
}

/** Verify a webhook payload signature against the raw request body. */
export function verifyWebhookSignature(rawBody: Buffer | string, signature: string): boolean {
  const expected = crypto
    .createHmac('sha256', env.razorpayWebhookSecret)
    .update(rawBody)
    .digest('hex');
  return timingSafeEqual(expected, signature);
}

function timingSafeEqual(a: string, b: string): boolean {
  const ba = Buffer.from(a);
  const bb = Buffer.from(b);
  if (ba.length !== bb.length) return false;
  return crypto.timingSafeEqual(ba, bb);
}
