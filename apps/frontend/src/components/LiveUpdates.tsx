import { useSubscription } from '@apollo/client/react';
import { SALE_STATUS_CHANGED, STOCK_UPDATED } from '../graphql/operations';
import { useCart } from '../hooks/cart';
import { useToast } from '../hooks/toast';

/**
 * Keeps the whole shop live. Subscription results are written into the Apollo cache by
 * product id, so every card, rail and detail page showing that product updates by itself.
 * This component only adds a toast when something in the shopper's cart is affected.
 */
export function LiveUpdates() {
  const cart = useCart();
  const toast = useToast();

  useSubscription(STOCK_UPDATED, {
    onData: ({ data }) => {
      const p = data.data?.stockUpdated;
      if (!p || !cart.items.some((i) => i.productId === p.id)) return;
      if (p.isSoldOut)
        toast.push({ tone: 'danger', title: 'An item in your cart just sold out', body: p.name });
      else if (p.isLowStock)
        toast.push({
          tone: 'warning',
          title: `Only ${p.stock} left`,
          body: `${p.name} is in your cart`,
        });
    },
  });
  useSubscription(SALE_STATUS_CHANGED);
  return null;
}
