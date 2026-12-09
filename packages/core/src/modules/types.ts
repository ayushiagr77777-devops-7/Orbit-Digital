import type { Ctx } from '../context/context';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type Resolvers = Record<string, any>;

export type ModuleName = 'catalog' | 'sale' | 'orders' | 'inventory' | 'reports';

/**
 * A GraphQL module has two halves:
 *  - types:      the types and their field resolvers. Pulled in when another module needs them.
 *  - operations: the Query/Mutation/Subscription fields. Only included when the module is selected.
 * This split lets the reports-only Fargate service reuse the Product type without exposing products().
 */
export interface GqlModule {
  name: ModuleName;
  dependsOn?: ModuleName[];
  types: string;
  typeResolvers?: Resolvers;
  operations?: string;
  operationResolvers?: Resolvers;
}

export type { Ctx };
