import { ArrowUpRight, Leaf } from "lucide-react";
import { Link } from "react-router-dom";
import type { Product } from "../../types/app";
import { PUBLIC_MINIMUM_STOCK } from "../../lib/inventory";

type ProductCardProps = {
  product: Product;
  variant?: "default" | "compact";
};

export default function ProductCard({
  product,
  variant = "default",
}: ProductCardProps) {
  const isCompact = variant === "compact";
  const imageUrl = product.images?.[0];
  const categorySlug = product.category?.slug;
  const purchasable = product.show_price && !product.is_upcoming
    ? (product.variants ?? []).filter((item) => item.is_active && item.available_stock > PUBLIC_MINIMUM_STOCK)
    : [];
  const activeVariants = (product.variants ?? []).filter((item) => item.is_active);
  const legacyPrice = product.show_price && !product.is_upcoming && activeVariants.length === 0 && product.price != null && Number.isFinite(Number(product.price))
    ? Number(product.price)
    : null;
  const startingPrice = purchasable.length
    ? Math.min(...purchasable.map((item) => Number(item.price)))
    : legacyPrice;
  const priceOnRequest = product.show_price && !product.is_upcoming && startingPrice === null && activeVariants.length === 0;
  const outOfStock = product.show_price && !product.is_upcoming && (product.variants?.length ?? 0) > 0 && purchasable.length === 0;

  // The detail route only needs the product slug; use a fallback route when a
  // product has no category assigned so the card never points back to the list.
  const detailPath = categorySlug
    ? "/products/" + categorySlug + "/" + product.slug
    : "/products/item/" + product.slug;

  return (
    <article
      className={
        "product-card group h-full overflow-hidden border border-[#e5e9dc] bg-[#fffefa] transition duration-300 hover:-translate-y-1 hover:border-[#b8d593] hover:shadow-[0_16px_32px_rgba(24,62,31,.12)] " +
        (isCompact
          ? "rounded-2xl shadow-[0_6px_18px_rgba(24,62,31,.055)]"
          : "rounded-[1.35rem] shadow-[0_10px_28px_rgba(24,62,31,.07)] hover:-translate-y-1.5 hover:shadow-[0_20px_42px_rgba(24,62,31,.14)]")
      }
    >
      <Link
        to={detailPath}
        className="flex h-full flex-col"
        aria-label={"View " + product.name + " details"}
      >
        <div
          className={
            "product-card__image relative grid place-items-center overflow-hidden bg-[radial-gradient(circle_at_50%_30%,#ffffff,#edf5e5_75%)] " +
            (isCompact ? "aspect-[4/3] sm:aspect-[1.55/1]" : "aspect-[4/3]")
          }
        >
          {imageUrl ? (
            <img
              src={imageUrl}
              alt={product.name}
              className="h-full w-full object-contain p-1.5 transition-transform duration-500 ease-out group-hover:scale-[1.02] sm:p-3"
              loading="lazy"
            />
          ) : (
            <Leaf
              className={isCompact ? "text-[#4abd00]" : "text-[#4abd00]"}
              size={isCompact ? 30 : 42}
              aria-hidden="true"
            />
          )}

          {outOfStock && (
            <span className="absolute right-3 top-3 rounded-full border border-red-100 bg-white/95 px-2.5 py-1 text-[.58rem] font-bold uppercase tracking-[.08em] text-red-700 shadow-sm sm:right-4 sm:top-4 sm:px-3 sm:text-[.62rem]">
              Out of stock
            </span>
          )}

          {product.is_upcoming && (
            <span
              className={
                "absolute left-3 top-3 rounded-full border border-white/70 bg-[#143b20]/90 font-bold uppercase text-white shadow-sm " +
                (isCompact
                  ? "px-2 py-1 text-[.52rem] tracking-[.1em]"
                  : "left-4 top-4 px-3 py-1 text-[.62rem] tracking-[.14em]")
              }
            >
              Coming soon
            </span>
          )}

          {product.category?.name && (
            <span
              className={
                "absolute bottom-2 left-2 max-w-[calc(100%-1rem)] truncate rounded-full border border-white/75 bg-white/90 font-bold uppercase text-[#39732c] shadow-sm backdrop-blur " +
                (isCompact
                  ? "px-2.5 py-1 text-[.52rem] tracking-[.08em]"
                  : "bottom-3 left-3 px-3 py-1 text-[.62rem] tracking-[.1em]")
              }
            >
              {product.category.name}
            </span>
          )}
        </div>

        <div
          className={
            "flex flex-1 flex-col " +
            (isCompact ? "p-2.5 sm:p-3.5" : "p-2.5 sm:p-5")
          }
        >
          <h2
            className={
              "min-w-0 break-words font-heading font-semibold leading-snug text-[#143b20] transition-colors group-hover:text-[#3f8124] " +
              (isCompact ? "text-xs leading-4 sm:text-base sm:leading-snug" : "text-sm leading-5 sm:text-xl sm:leading-snug")
            }
          >
            {product.name}
          </h2>

          {product.short_description && (
            <p
              className={
                "min-w-0 break-words text-[#667365] " +
                (isCompact
                  ? "mt-1.5 line-clamp-2 text-xs leading-5"
                  : "mt-1 line-clamp-2 text-[11px] leading-4 sm:mt-2 sm:line-clamp-3 sm:text-sm sm:leading-6")
              }
            >
              {product.short_description}
            </p>
          )}

          {product.pack_sizes && product.pack_sizes.length > 0 && (
            <p
              className={
                "text-[#71806f] " +
                (isCompact
                  ? "mt-2 text-[.65rem] leading-4"
                  : "mt-2 text-[10px] leading-4 sm:mt-3 sm:text-xs sm:leading-5")
              }
            >
              Pack sizes: {(product.variants?.filter((item) => item.is_active).map((item) => item.pack_size) ?? product.pack_sizes).join(", ")}
            </p>
          )}

          {startingPrice !== null && (
            <p className="mt-2 text-xs font-bold text-[#26712e] sm:text-sm">
              {purchasable.length
                ? `From ${new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 2 }).format(startingPrice)}`
                : `Price ${new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 2 }).format(startingPrice)}`}
            </p>
          )}
          {priceOnRequest && (
            <p className="mt-2 text-xs font-semibold text-[#71806f] sm:text-sm">Price on request</p>
          )}

          <div
            className={
              "mt-auto flex items-center justify-between gap-2 border-t border-[#edf0e8] " +
              (isCompact ? "pt-2 sm:pt-2.5" : "gap-2 pt-2.5 sm:gap-3 sm:pt-4")
            }
          >
            <span
              className={
                "font-semibold text-[#39732c] " +
                (isCompact ? "text-[.62rem] leading-4 sm:text-[.68rem]" : "text-[10px] leading-4 sm:text-sm")
              }
            >
              {product.is_upcoming
                ? "View product details"
                : outOfStock ? "Out of stock · View details"
                : purchasable.length > 0 ? "Choose pack & add to cart"
                : startingPrice !== null ? "View price & enquire" : "View details & enquire"}
            </span>
            <span
              className={
                "grid shrink-0 place-items-center rounded-full bg-[#eaf5df] text-[#28652c] transition-all duration-300 group-hover:translate-x-0.5 group-hover:bg-[#4abd00] group-hover:text-[#143b20] " +
                (isCompact ? "size-7" : "size-7 sm:size-9")
              }
            >
              <ArrowUpRight size={isCompact ? 14 : 16} aria-hidden="true" />
            </span>
          </div>
        </div>
      </Link>
    </article>
  );
}
