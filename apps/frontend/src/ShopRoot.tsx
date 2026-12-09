import { ApolloProvider } from '@apollo/client/react';
import { createApi, type Api } from './apollo/api';
import { LiveUpdates } from './components/LiveUpdates';
import { ShopLayout } from './components/layout/ShopLayout';
import { CartProvider } from './hooks/cart';
import { ConnectionProvider } from './hooks/live';
import { SaleProvider } from './hooks/sale';
import { ToastProvider } from './hooks/toast';

// One client for the whole life of the page. It must NOT be disposed in a React effect
// cleanup: React StrictMode runs that cleanup once on purpose in development, which
// would kill the WebSocket and leave the shop stuck on "Reconnecting...".
let shopApi: Api | undefined;
const getShopApi = () => (shopApi ??= createApi());

/** Everything the shopper side needs: data, live updates, cart, sale clock, toasts. */
export default function ShopRoot() {
  const api = { current: getShopApi() };

  return (
    <ApolloProvider client={api.current.client}>
      <ConnectionProvider value={api.current.connection}>
        <ToastProvider>
          <CartProvider>
            <SaleProvider>
              <LiveUpdates />
              <ShopLayout />
            </SaleProvider>
          </CartProvider>
        </ToastProvider>
      </ConnectionProvider>
    </ApolloProvider>
  );
}
