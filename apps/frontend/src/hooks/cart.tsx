import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';

export const MAX_CART_LINES = 5;
export interface CartItem {
  productId: string;
  quantity: number;
}
export type AddResult = 'added' | 'increased' | 'maxed' | 'full';

interface CartApi {
  items: CartItem[];
  count: number;
  /** cap = the most the shopper may hold: min(maxPerCustomer, stock). */
  add(productId: string, cap: number): AddResult;
  setQuantity(productId: string, quantity: number, cap: number): void;
  remove(productId: string): void;
  clear(): void;
}

const KEY = 'orbit.cart.v1';
const Ctx = createContext<CartApi | null>(null);

function load(): CartItem[] {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? '[]') as CartItem[];
    return raw
      .filter(
        (i) => typeof i.productId === 'string' && Number.isInteger(i.quantity) && i.quantity > 0,
      )
      .slice(0, MAX_CART_LINES);
  } catch {
    return [];
  }
}

/** The cart lives in the browser (feature #6). Nothing is sent to the server until checkout. */
export function CartProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<CartItem[]>(load);

  useEffect(() => {
    try {
      localStorage.setItem(KEY, JSON.stringify(items));
    } catch {
      /* private mode: cart stays in memory */
    }
  }, [items]);

  // The latest items, readable at call time. React may run a state updater later, so the
  // answer to "was it added?" must be decided here, not inside setItems.
  const itemsRef = useRef(items);
  itemsRef.current = items;

  const add = useCallback<CartApi['add']>((productId, cap) => {
    const cur = itemsRef.current;
    const found = cur.find((i) => i.productId === productId);
    let next: CartItem[];
    let result: AddResult;
    if (found) {
      if (found.quantity >= cap) return 'maxed';
      result = 'increased';
      next = cur.map((i) => (i.productId === productId ? { ...i, quantity: i.quantity + 1 } : i));
    } else {
      if (cur.length >= MAX_CART_LINES) return 'full';
      if (cap < 1) return 'maxed';
      result = 'added';
      next = [...cur, { productId, quantity: 1 }];
    }
    // Update the ref straight away too, so two quick clicks see each other.
    itemsRef.current = next;
    setItems(next);
    return result;
  }, []);

  const setQuantity = useCallback<CartApi['setQuantity']>((productId, quantity, cap) => {
    const q = Math.max(1, Math.min(quantity, Math.max(1, cap)));
    setItems((cur) => cur.map((i) => (i.productId === productId ? { ...i, quantity: q } : i)));
  }, []);
  const remove = useCallback(
    (productId: string) => setItems((c) => c.filter((i) => i.productId !== productId)),
    [],
  );
  const clear = useCallback(() => setItems([]), []);

  const value = useMemo(
    () => ({
      items,
      count: items.reduce((n, i) => n + i.quantity, 0),
      add,
      setQuantity,
      remove,
      clear,
    }),
    [items, add, setQuantity, remove, clear],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useCart(): CartApi {
  const c = useContext(Ctx);
  if (!c) throw new Error('useCart must be used inside CartProvider');
  return c;
}
