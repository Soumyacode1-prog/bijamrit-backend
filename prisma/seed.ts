import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

// Mirrors the frontend product catalogue (assets/store.js).
const PRODUCTS = [
  { slug: 'classic', name: 'Classic Makhana',      price: 199,  oldPrice: 249,  rating: 4.8, reviews: 214, weight: '100g',     image: 'assets/img/img-2.webp', category: 'Roasted' },
  { slug: 'raw',     name: 'Raw Makhana',          price: 179,  oldPrice: 219,  rating: 4.6, reviews: 121, weight: '250g',     image: 'assets/img/img-5.webp', category: 'Raw' },
  { slug: 'peri',    name: 'Peri Peri Makhana',    price: 219,  oldPrice: 279,  rating: 4.7, reviews: 186, weight: '100g',     image: 'assets/img/img-0.webp', category: 'Flavoured' },
  { slug: 'pudina',  name: 'Pudina Makhana',       price: 209,  oldPrice: 269,  rating: 4.6, reviews: 142, weight: '100g',     image: 'assets/img/img-3.webp', category: 'Flavoured' },
  { slug: 'cheese',  name: 'Cheese Makhana',       price: 229,  oldPrice: 299,  rating: 4.7, reviews: 168, weight: '100g',     image: 'assets/img/img-1.webp', category: 'Flavoured' },
  { slug: 'combo',   name: 'Roasted Combo Pack',   price: 749,  oldPrice: 999,  rating: 4.9, reviews: 96,  weight: '4 × 100g', image: 'assets/img/img-2.webp', category: 'Combo' },
  { slug: 'festive', name: 'Festive Gift Box',     price: 1299, oldPrice: 1699, rating: 5.0, reviews: 58,  weight: '500g',     image: 'assets/img/img-4.webp', category: 'Combo' },
  { slug: 'mint',    name: 'Mint Magic Makhana',   price: 199,  oldPrice: null, rating: 4.5, reviews: 74,  weight: '100g',     image: 'assets/img/img-3.webp', category: 'Flavoured' },
  { slug: 'cream',   name: 'Cream & Onion Makhana',price: 229,  oldPrice: null, rating: 4.8, reviews: 133, weight: '100g',     image: 'assets/img/img-1.webp', category: 'Flavoured' },
  { slug: 'tangy',   name: 'Tangy Tomato Makhana', price: 209,  oldPrice: 255,  rating: 4.6, reviews: 88,  weight: '100g',     image: 'assets/img/img-0.webp', category: 'Flavoured' },
];

async function main() {
  for (const p of PRODUCTS) {
    await prisma.product.upsert({
      where: { slug: p.slug },
      update: { ...p },
      create: { ...p },
    });
  }
  console.log(`Seeded ${PRODUCTS.length} products.`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
