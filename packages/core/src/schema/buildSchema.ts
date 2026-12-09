import { makeExecutableSchema } from '@graphql-tools/schema';
import type { GraphQLSchema } from 'graphql';
import { ALL_MODULES, type GqlModule, type ModuleName } from '../modules';
import { sharedResolvers, sharedTypes } from '../modules/shared';

const ROOTS = ['Query', 'Mutation', 'Subscription'] as const;

export function parseModules(list: string[]): ModuleName[] {
  if (list.length === 0 || list.includes('all')) return Object.keys(ALL_MODULES) as ModuleName[];
  for (const name of list) {
    if (!(name in ALL_MODULES)) throw new Error(`Unknown module "${name}"`);
  }
  return list as ModuleName[];
}

/**
 * Builds a schema containing only the chosen modules.
 * Modules a chosen module depends on contribute their TYPES only, never their operations.
 * Which runtime serves which module is a deployment decision, not a code change.
 */
export function buildSchema(opts: { modules: ModuleName[] }): GraphQLSchema {
  const selected = new Set(opts.modules);
  const withTypes = new Set<ModuleName>(selected);
  const visit = (name: ModuleName) => {
    for (const dep of ALL_MODULES[name].dependsOn ?? []) {
      if (!withTypes.has(dep)) {
        withTypes.add(dep);
        visit(dep);
      }
    }
  };
  selected.forEach(visit);

  const typeDefs: string[] = [sharedTypes];
  const resolvers: Record<string, unknown>[] = [sharedResolvers];
  const operationDefs: string[] = [];

  for (const name of withTypes) {
    const m: GqlModule = ALL_MODULES[name];
    typeDefs.push(m.types);
    if (m.typeResolvers) resolvers.push(m.typeResolvers);
    if (selected.has(name)) {
      if (m.operations) operationDefs.push(m.operations);
      if (m.operationResolvers) resolvers.push(m.operationResolvers);
    }
  }

  // Declare a root type only if some selected module adds fields to it, because
  // GraphQL does not allow an empty root type (a reports-only schema has no Mutation).
  const operations = operationDefs.join('\n');
  const roots = ROOTS.filter((r) => operations.includes(`extend type ${r}`)).map(
    (r) => `type ${r}`,
  );

  return makeExecutableSchema({
    typeDefs: [...typeDefs, ...roots, operations],
    resolvers: mergeResolvers(resolvers),
  });
}

function mergeResolvers(list: Record<string, unknown>[]): Record<string, Record<string, unknown>> {
  const out: Record<string, Record<string, unknown>> = {};
  for (const r of list) {
    for (const [type, fields] of Object.entries(r)) {
      out[type] = { ...out[type], ...(fields as Record<string, unknown>) };
    }
  }
  return out;
}
