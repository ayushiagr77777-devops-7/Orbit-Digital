import type { Ctx } from '../context/context';
import type { Sale } from '../domain';
import { badInput, notFound } from '../errors';
import { publishSale } from './events';

export async function updateSaleWindow(ctx: Ctx, startsAt: Date, endsAt: Date): Promise<Sale> {
  if (Number.isNaN(startsAt.getTime()) || Number.isNaN(endsAt.getTime()))
    throw badInput('Invalid date');
  if (endsAt <= startsAt) throw badInput('The sale must end after it starts');
  const r = await ctx.db.query<Sale>(
    `UPDATE sales SET starts_at = $1, ends_at = $2, updated_at = now() WHERE is_active
     RETURNING id, name, starts_at AS "startsAt", ends_at AS "endsAt"`,
    [startsAt, endsAt],
  );
  const sale = r.rows[0];
  if (!sale) throw notFound('No active sale');
  await publishSale(ctx, sale);
  return sale;
}
