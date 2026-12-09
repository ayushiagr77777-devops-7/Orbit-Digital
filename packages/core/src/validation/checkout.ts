import { z } from 'zod';
import { badInput } from '../errors';

export const MAX_LINES = 5;
export const MAX_QTY_PER_LINE = 10;

const checkoutSchema = z.object({
  email: z.email().max(254),
  idempotencyKey: z
    .string()
    .min(16)
    .max(128)
    .regex(/^[A-Za-z0-9._:-]+$/),
  lines: z
    .array(
      z.object({
        productId: z.uuid(),
        quantity: z.number().int().min(1).max(MAX_QTY_PER_LINE),
      }),
    )
    .min(1)
    .max(MAX_LINES),
});
export type CheckoutInput = z.infer<typeof checkoutSchema>;

export function parseCheckoutInput(raw: unknown): CheckoutInput {
  const r = checkoutSchema.safeParse(raw);
  if (!r.success) {
    const first = r.error.issues[0];
    throw badInput(
      `Invalid checkout: ${first?.path.join('.') || 'input'} ${first?.message ?? ''}`.trim(),
    );
  }
  const ids = new Set(r.data.lines.map((l) => l.productId));
  if (ids.size !== r.data.lines.length)
    throw badInput('Each product can appear only once in a cart');
  return r.data;
}

export const restockSchema = z.object({
  productId: z.uuid(),
  quantity: z.number().int().min(1).max(100_000),
});
