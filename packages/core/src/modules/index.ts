import { catalogModule } from './catalog';
import { inventoryModule } from './inventory';
import { ordersModule } from './orders';
import { reportsModule } from './reports';
import { saleModule } from './sale';
import type { GqlModule, ModuleName } from './types';

export const ALL_MODULES: Record<ModuleName, GqlModule> = {
  catalog: catalogModule,
  sale: saleModule,
  orders: ordersModule,
  inventory: inventoryModule,
  reports: reportsModule,
};
export type { GqlModule, ModuleName };
