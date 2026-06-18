import nodemailer from 'nodemailer';
import { env } from '../env';

let transporter: nodemailer.Transporter | null = null;

function getTransporter(): nodemailer.Transporter | null {
  if (!env.smtpHost || !env.smtpUser) {
    return null; // email not configured — we log instead of crashing
  }
  if (!transporter) {
    transporter = nodemailer.createTransport({
      host: env.smtpHost,
      port: env.smtpPort,
      secure: env.smtpPort === 465,
      auth: { user: env.smtpUser, pass: env.smtpPass },
    });
  }
  return transporter;
}

async function send(to: string, subject: string, html: string): Promise<void> {
  const t = getTransporter();
  if (!t) {
    console.log(`[email:skipped — SMTP not configured] to=${to} subject="${subject}"`);
    return;
  }
  await t.sendMail({ from: env.mailFrom, to, subject, html });
}

export function sendOtpEmail(to: string, code: string, purpose: 'verify' | 'login'): Promise<void> {
  // Dev convenience: when SMTP isn't configured (and not in production), print the
  // code so you can test the flow locally. Never logs in production.
  if (!getTransporter() && !env.isProd) {
    console.log(`[dev OTP] ${purpose} code for ${to}: ${code}`);
  }
  const title = purpose === 'verify' ? 'Verify your email' : 'Your login code';
  return send(
    to,
    `Bijamrit — ${title} (${code})`,
    `<div style="font-family:sans-serif;max-width:480px;margin:auto">
       <h2>${title}</h2>
       <p>Your one-time code is:</p>
       <div style="font-size:30px;font-weight:800;letter-spacing:6px;color:#355a6e">${code}</div>
       <p style="color:#667">It expires in ${env.otpTtlMin} minutes. If you didn't request this, ignore this email.</p>
       <p style="color:#999">— Bijamrit 🪶</p>
     </div>`
  );
}

interface OrderEmailData {
  orderId: string;
  items: { name: string; weight: string; qty: number; unitPrice: number }[];
  subtotal: number;
  discount: number;
  shipping: number;
  total: number;
  address: Record<string, unknown>;
}

const inr = (n: number) => '₹' + n.toLocaleString('en-IN');

export function sendOrderConfirmation(to: string, name: string, o: OrderEmailData): Promise<void> {
  const rows = o.items
    .map(
      (i) => `<tr>
        <td style="padding:8px 0">${i.name} <span style="color:#888">(${i.weight}) ×${i.qty}</span></td>
        <td style="padding:8px 0;text-align:right">${inr(i.unitPrice * i.qty)}</td>
      </tr>`
    )
    .join('');
  const addr = o.address as Record<string, string>;
  return send(
    to,
    `Bijamrit — Order confirmed (#${o.orderId.slice(-8).toUpperCase()})`,
    `<div style="font-family:sans-serif;max-width:560px;margin:auto;color:#222">
       <h2>Thank you, ${name}! 🪶</h2>
       <p>Your order <b>#${o.orderId.slice(-8).toUpperCase()}</b> is confirmed and being prepared.</p>
       <table style="width:100%;border-collapse:collapse;margin:16px 0">
         ${rows}
         <tr><td style="padding-top:10px;border-top:1px solid #eee">Subtotal</td><td style="padding-top:10px;border-top:1px solid #eee;text-align:right">${inr(o.subtotal)}</td></tr>
         <tr><td>Discount</td><td style="text-align:right">${o.discount ? '−' + inr(o.discount) : inr(0)}</td></tr>
         <tr><td>Shipping</td><td style="text-align:right">${o.shipping ? inr(o.shipping) : 'Free'}</td></tr>
         <tr><td style="font-weight:800;font-size:18px;padding-top:8px">Total</td><td style="font-weight:800;font-size:18px;padding-top:8px;text-align:right">${inr(o.total)}</td></tr>
       </table>
       <p style="color:#555"><b>Shipping to:</b><br>
         ${[addr.firstName, addr.lastName].filter(Boolean).join(' ')}<br>
         ${addr.address ?? ''}<br>
         ${[addr.city, addr.state, addr.pin].filter(Boolean).join(', ')}</p>
       <p style="color:#999">We'll email you tracking details once it ships. — Bijamrit</p>
     </div>`
  );
}
