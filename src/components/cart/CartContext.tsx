import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import type { Product, ProductVariant } from "../../types/app";
import { PUBLIC_MINIMUM_STOCK } from "../../lib/inventory";

export type CartLine = {
  variant_id: string;
  product_id: string;
  product_name: string;
  product_slug: string;
  category_slug: string;
  pack_size: string;
  image_url: string | null;
  unit_price: number;
  quantity: number;
  available_stock: number;
};
type CartContextValue = {
  items: CartLine[];
  count: number;
  subtotal: number;
  pendingOrderId: string | null;
  directItem: CartLine | null;
  buyNow: (product: Product, variant: ProductVariant, quantity?: number) => void;
  clearBuyNow: () => void;
  add: (product: Product, variant: ProductVariant, quantity?: number) => void;
  setQuantity: (variantId: string, quantity: number) => void;
  remove: (variantId: string) => void;
  clear: () => void;
  setPendingOrderId: (id: string | null) => void;
};
const CartContext = createContext<CartContextValue | null>(null);
const CART_KEY = "saveeco-cart-v1";
const ORDER_KEY = "saveeco-pending-order-v1";
const DIRECT_KEY = "saveeco-buy-now-v1";
function readCart(): CartLine[] {
  try { const value = JSON.parse(localStorage.getItem(CART_KEY) ?? "[]"); return Array.isArray(value) ? value : []; } catch { return []; }
}
function readDirectItem(): CartLine | null {
  try { const value = JSON.parse(sessionStorage.getItem(DIRECT_KEY) ?? "null"); return value && typeof value.variant_id === "string" ? value : null; } catch { return null; }
}
export function CartProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<CartLine[]>(readCart);
  const [directItem, setDirectItem] = useState<CartLine | null>(readDirectItem);
  const [pendingOrderId, setPending] = useState<string | null>(() => localStorage.getItem(ORDER_KEY));
  useEffect(() => { localStorage.setItem(CART_KEY, JSON.stringify(items)); }, [items]);
  useEffect(() => { pendingOrderId ? localStorage.setItem(ORDER_KEY, pendingOrderId) : localStorage.removeItem(ORDER_KEY); }, [pendingOrderId]);
  useEffect(() => { directItem ? sessionStorage.setItem(DIRECT_KEY, JSON.stringify(directItem)) : sessionStorage.removeItem(DIRECT_KEY); }, [directItem]);
  const value = useMemo<CartContextValue>(() => ({
    items,
    count: items.reduce((sum, item) => sum + item.quantity, 0),
    subtotal: items.reduce((sum, item) => sum + item.unit_price * item.quantity, 0),
    pendingOrderId,
    directItem,
    buyNow(product, variant, quantity = 1) {
      const line: CartLine = { variant_id: variant.id, product_id: product.id, product_name: product.name, product_slug: product.slug, category_slug: product.category?.slug ?? "products", pack_size: variant.pack_size, image_url: product.images?.[0] ?? null, unit_price: Number(variant.price), quantity: Math.max(1, Math.min(99, variant.available_stock - PUBLIC_MINIMUM_STOCK, quantity)), available_stock: variant.available_stock };
      setDirectItem(line);
      setPending(null);
    },
    clearBuyNow() { setDirectItem(null); },
    add(product, variant, quantity = 1) {
      setItems((current) => {
        const existing = current.find((item) => item.variant_id === variant.id);
        const maxQty = Math.max(0, Math.min(99, variant.available_stock - PUBLIC_MINIMUM_STOCK));
        const nextQty = (existing?.quantity ?? 0) + quantity;
        if (maxQty < 1 || nextQty > maxQty) return current;
        const line: CartLine = { variant_id: variant.id, product_id: product.id, product_name: product.name, product_slug: product.slug, category_slug: product.category?.slug ?? "products", pack_size: variant.pack_size, image_url: product.images?.[0] ?? null, unit_price: Number(variant.price), quantity: nextQty, available_stock: variant.available_stock };
        return existing ? current.map((item) => item.variant_id === variant.id ? line : item) : [...current, line];
      });
      setPending(null);
    },
    setQuantity(variantId, quantity) {
      setItems((current) => current.flatMap((item) => item.variant_id !== variantId ? [item] : quantity <= 0 ? [] : [{ ...item, quantity: Math.max(1, Math.min(99, item.available_stock - PUBLIC_MINIMUM_STOCK, quantity)) }]));
      setPending(null);
    },
    remove(variantId) { setItems((current) => current.filter((item) => item.variant_id !== variantId)); setPending(null); },
    clear() { setItems([]); setPending(null); },
    setPendingOrderId: setPending,
  }), [items, pendingOrderId, directItem]);
  return <CartContext.Provider value={value}>{children}</CartContext.Provider>;
}
export function useCart() {
  const context = useContext(CartContext);
  if (!context) throw new Error("useCart must be used inside CartProvider");
  return context;
}
