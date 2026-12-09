import { useCart } from '../../hooks/cart';
import { useSale } from '../../hooks/sale';
import { useToast } from '../../hooks/toast';
import type { Product } from '../../graphql/operations';

/** Shared "Add to cart" rules for cards, rails and the detail page. */
export function useAddToCart(
  product: Pick<Product, 'id' | 'name' | 'stock' | 'maxPerCustomer' | 'isSoldOut'>,
) {
  const cart = useCart();
  const { status } = useSale();
  const toast = useToast();

  const cap = Math.min(product.maxPerCustomer, product.stock);
  const inCart = cart.items.find((i) => i.productId === product.id)?.quantity ?? 0;
  let blocked: string | null = null;
  if (product.isSoldOut) blocked = 'Sold out';
  else if (status === 'UPCOMING') blocked = 'Sale starts soon';
  else if (status === 'ENDED') blocked = 'Sale ended';

  const add = () => {
    const r = cart.add(product.id, cap);
    if (r === 'full')
      toast.push({
        tone: 'warning',
        title: 'Your cart is full',
        body: 'You can buy up to 5 different products at once.',
      });
    else if (r === 'maxed')
      toast.push({
        tone: 'warning',
        title: `Limit reached: ${cap} per customer`,
        body: product.name,
      });
    else toast.push({ tone: 'success', title: 'Added to cart', body: product.name });
    return r;
  };
  return { add, blocked, inCart, cap };
}
