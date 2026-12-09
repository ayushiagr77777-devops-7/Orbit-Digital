import { GraphQLScalarType, Kind } from 'graphql';
import { badInput } from '../errors';

export const sharedTypes = /* GraphQL */ `
  scalar DateTime
  "Money in paise as a 64-bit integer, sent as a decimal string. Used for sums that can pass 2^31."
  scalar Paise

  enum Category {
    SMARTPHONES
    LAPTOPS
    TVS
    AUDIO
    GAMING
    WEARABLES
    SMART_HOME
    ACCESSORIES
  }
  enum SaleStatus {
    UPCOMING
    LIVE
    ENDED
  }
  enum StockEventType {
    SALE
    RESTOCK
    ADJUSTMENT
  }
  enum CheckoutStatus {
    CONFIRMED
    REJECTED
  }
  enum FailReason {
    SOLD_OUT
    INSUFFICIENT_STOCK
    LIMIT_EXCEEDED
    SALE_NOT_LIVE
    INVALID_PRODUCT
  }
`;

export const DateTime = new GraphQLScalarType({
  name: 'DateTime',
  serialize(v) {
    const d = v instanceof Date ? v : new Date(v as string | number);
    if (Number.isNaN(d.getTime())) throw new TypeError('Invalid DateTime');
    return d.toISOString();
  },
  parseValue(v) {
    const d = new Date(v as string);
    if (typeof v !== 'string' || Number.isNaN(d.getTime())) throw badInput('Invalid DateTime');
    return d;
  },
  parseLiteral(ast) {
    const d = ast.kind === Kind.STRING ? new Date(ast.value) : null;
    if (!d || Number.isNaN(d.getTime())) throw badInput('Invalid DateTime');
    return d;
  },
});

export const Paise = new GraphQLScalarType({
  name: 'Paise',
  serialize(v) {
    return BigInt(v as string | number | bigint).toString();
  },
  parseValue(v) {
    if (typeof v === 'string' && /^\d+$/.test(v)) return BigInt(v);
    if (typeof v === 'number' && Number.isSafeInteger(v) && v >= 0) return BigInt(v);
    throw badInput('Invalid Paise value');
  },
  parseLiteral(ast) {
    if ((ast.kind === Kind.STRING || ast.kind === Kind.INT) && /^\d+$/.test(ast.value)) {
      return BigInt(ast.value);
    }
    throw badInput('Invalid Paise value');
  },
});

export const sharedResolvers = { DateTime, Paise };
