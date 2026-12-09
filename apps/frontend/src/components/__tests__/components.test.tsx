import { act, render, renderHook, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { describe, expect, it } from 'vitest';
import type { Product } from '../../graphql/operations';
import { CartProvider, MAX_CART_LINES, useCart } from '../../hooks/cart';
import { applyFilters } from '../../pages/Listing';
import { ProductBadges } from '../product/live';
import { PriceBlock } from '../product/PriceBlock';

const product = (over: Partial<Product> = {}): Product =>
  ({
    id: 'p1',
    sku: 'SKU-1',
    name: 'Pixelon Pro 15',
    category: 'SMARTPHONES',
    imageKey: 'phone',
    mrp: 7999900,
    salePrice: 5499900,
    currentPrice: 5499900,
    discountPercent: 31,
    stock: 40,
    startingStock: 100,
    lowStockThreshold: 10,
    maxPerCustomer: 2,
    isDoorbuster: false,
    isSoldOut: false,
    isLowStock: false,
    ...over,
  }) as Product;

describe('ProductBadges (feature #5)', () => {
  it('shows the Doorbuster badge', () => {
    render(<ProductBadges product={product({ isDoorbuster: true })} />);
    expect(screen.getByText('Doorbuster')).toBeInTheDocument();
  });

  it('warns "Only X left" when stock is low', () => {
    render(<ProductBadges product={product({ isLowStock: true, stock: 5 })} />);
    expect(screen.getByText('Only 5 left')).toBeInTheDocument();
  });

  it('shows SOLD OUT instead of the low-stock warning', () => {
    render(<ProductBadges product={product({ isLowStock: true, isSoldOut: true, stock: 0 })} />);
    expect(screen.getByText('SOLD OUT')).toBeInTheDocument();
    expect(screen.queryByText(/left/)).not.toBeInTheDocument();
  });
});

describe('PriceBlock (feature #1)', () => {
  it('shows the sale price, MRP struck through and % off in rupees', () => {
    const { container } = render(<PriceBlock product={product()} />);
    expect(screen.getByText('₹54,999')).toBeInTheDocument();
    expect(container.querySelector('s')?.textContent).toContain('₹79,999');
    expect(screen.getByText('31% off')).toBeInTheDocument();
    expect(screen.getByText('Inclusive of all taxes')).toBeInTheDocument();
  });

  it('shows only the MRP outside the sale', () => {
    const { container } = render(<PriceBlock product={product({ currentPrice: 7999900 })} />);
    expect(container.querySelector('s')).toBeNull();
    expect(screen.queryByText(/% off/)).not.toBeInTheDocument();
  });
});

describe('Cart rules (feature #6)', () => {
  const wrapper = ({ children }: { children: ReactNode }) => (
    <CartProvider>{children}</CartProvider>
  );

  it(`holds at most ${MAX_CART_LINES} different products`, () => {
    localStorage.clear();
    const { result } = renderHook(() => useCart(), { wrapper });
    const results: string[] = [];
    for (let i = 0; i < 6; i++) act(() => void results.push(result.current.add(`p${i}`, 2)));
    expect(result.current.items).toHaveLength(MAX_CART_LINES);
    expect(results.at(-1)).toBe('full');
  });

  it('never lets the quantity pass the per-customer cap', () => {
    localStorage.clear();
    const { result } = renderHook(() => useCart(), { wrapper });
    const results: string[] = [];
    for (let i = 0; i < 3; i++) act(() => void results.push(result.current.add('door', 1)));
    expect(result.current.items[0]?.quantity).toBe(1);
    expect(results.slice(1)).toEqual(['maxed', 'maxed']);
    act(() => result.current.setQuantity('door', 9, 1));
    expect(result.current.items[0]?.quantity).toBe(1);
  });
});

describe('Listing filters and sorting (feature #2)', () => {
  const list = [
    product({ id: 'a', currentPrice: 100000, stock: 30, isDoorbuster: true }),
    product({ id: 'b', currentPrice: 300000, stock: 0, isSoldOut: true }),
    product({ id: 'c', currentPrice: 200000, stock: 3 }),
  ];
  const none = { min: '', max: '', discount: 0, inStock: false, doorbusters: false };

  it('hides sold-out items when "in stock only" is on', () => {
    expect(applyFilters(list, { ...none, inStock: true }, 'priceAsc').map((p) => p.id)).toEqual([
      'a',
      'c',
    ]);
  });

  it('keeps only doorbusters', () => {
    expect(applyFilters(list, { ...none, doorbusters: true }, 'priceAsc').map((p) => p.id)).toEqual(
      ['a'],
    );
  });

  it('sorts by fewest left, sold out last', () => {
    expect(applyFilters(list, none, 'fewest').map((p) => p.id)).toEqual(['c', 'a', 'b']);
  });
});
