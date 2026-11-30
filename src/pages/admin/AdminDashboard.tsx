import { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowRight,
  ArrowUpRight,
  ClipboardList,
  Image as ImageIcon,
  MessageCircle,
  Package,
  Sprout,
  TrendingUp,
  UsersRound,
} from "lucide-react";
import { Link } from "react-router-dom";
import { supabase } from "../../lib/supabase";
import farmHero from "../../assets/admin-dashboard/admin-farm-hero.webp";
import productsBg from "../../assets/admin-dashboard/admin-products-card.webp";
import enquiriesBg from "../../assets/admin-dashboard/admin-enquiries-card.webp";
import partnersBg from "../../assets/admin-dashboard/admin-partners-card.webp";
import galleryBg from "../../assets/admin-dashboard/admin-gallery-card.webp";

type Counts = { products: number; enquiries: number; partners: number; gallery: number };
type WeekCounts = Counts;
type ProductRow = { id: string; name_en: string; created_at: string };
type EnquiryRow = { id: string; name: string; subject: string | null; created_at: string };
type PartnerRow = { id: string; name: string; firm_name: string | null; created_at: string };
type GalleryRow = { id: string; title_en: string | null; created_at: string };
type ActivityRow = { id: string; title: string; detail: string; created_at: string; route: string; kind: string };
type OrderRange = "today" | "week" | "year";
type OrderTrendPoint = { key: string; label: string; detail: string; count: number };

const emptyCounts: Counts = { products: 0, enquiries: 0, partners: 0, gallery: 0 };

function useCountUp(target: number, active: boolean, duration = 1900) {
  const [value, setValue] = useState(0);
  const frameRef = useRef<number | null>(null);

  useEffect(() => {
    if (!active || target <= 0) {
      setValue(0);
      return;
    }

    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setValue(target);
      return;
    }

    const startTime = performance.now();
    const tick = (now: number) => {
      const progress = Math.min((now - startTime) / duration, 1);
      // Ease in and out so the counter starts gently, moves steadily, then settles.
      const eased = progress < 0.5
        ? 4 * progress * progress * progress
        : 1 - Math.pow(-2 * progress + 2, 3) / 2;
      const nextValue = progress === 1 ? target : Math.round(target * eased);
      setValue((current) => current === nextValue ? current : nextValue);
      if (progress < 1) frameRef.current = requestAnimationFrame(tick);
    };

    frameRef.current = requestAnimationFrame(tick);
    return () => {
      if (frameRef.current) cancelAnimationFrame(frameRef.current);
    };
  }, [target, active, duration]);

  return value;
}

function CountUp({ value, loading }: { value: number; loading: boolean }) {
  const current = useCountUp(value, !loading);

  return <>{loading ? "…" : current}</>;
}

function getDayKey(value: Date) {
  return `${value.getFullYear()}-${String(value.getMonth() + 1).padStart(2, "0")}-${String(value.getDate()).padStart(2, "0")}`;
}

function formatActivityDate(value: string) {
  const date = new Date(value);
  const today = new Date();
  if (getDayKey(date) === getDayKey(today)) {
    return date.toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" });
  }
  const yesterday = new Date();
  yesterday.setDate(yesterday.getDate() - 1);
  if (getDayKey(date) === getDayKey(yesterday)) return "Yesterday";
  return date.toLocaleDateString("en-IN", { day: "2-digit", month: "short" });
}

function OrdersTrendChart() {
  const [range, setRange] = useState<OrderRange>("week");
  const [orderDates, setOrderDates] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [activePoint, setActivePoint] = useState<number | null>(null);

  useEffect(() => {
    let active = true;
    const now = new Date();
    const start = new Date(now);
    start.setHours(0, 0, 0, 0);
    if (range === "week") start.setDate(start.getDate() - 6);
    if (range === "year") {
      start.setDate(1);
      start.setMonth(start.getMonth() - 11);
    }
    const end = new Date(now);
    end.setHours(0, 0, 0, 0);
    end.setDate(end.getDate() + 1);

    async function loadOrders() {
      setLoading(true);
      setError("");
      setActivePoint(null);
      if (!supabase) {
        setOrderDates([]);
        setError("Supabase is not configured.");
        setLoading(false);
        return;
      }

      try {
        const timestamps: string[] = [];
        const pageSize = 1000;
        for (let from = 0; from < 50000; from += pageSize) {
          const { data, error: queryError } = await supabase
            .from("orders")
            .select("created_at")
            .gte("created_at", start.toISOString())
            .lt("created_at", end.toISOString())
            .order("created_at", { ascending: true })
            .range(from, from + pageSize - 1);
          if (queryError) throw queryError;
          const page = (data ?? []) as Array<{ created_at: string }>;
          timestamps.push(...page.map((order) => order.created_at));
          if (page.length < pageSize) break;
        }
        if (active) setOrderDates(timestamps);
      } catch (loadError) {
        if (!active) return;
        setError(loadError instanceof Error ? loadError.message : "Orders could not be loaded.");
        setOrderDates([]);
      } finally {
        if (active) setLoading(false);
      }
    }

    void loadOrders();
    return () => { active = false; };
  }, [range]);

  const points = useMemo<OrderTrendPoint[]>(() => {
    const now = new Date();
    if (range === "today") {
      const hours = [0, 3, 6, 9, 12, 15, 18, 21];
      return hours.map((hour) => {
        const tickDate = new Date(now);
        tickDate.setHours(hour, 0, 0, 0);
        const endDate = new Date(tickDate);
        endDate.setHours(endDate.getHours() + 3);
        return {
          key: String(hour),
          label: tickDate.toLocaleTimeString("en-IN", { hour: "numeric", hour12: true }).replace(" ", ""),
          detail: `${tickDate.toLocaleTimeString("en-IN", { hour: "numeric", hour12: true })} – ${endDate.toLocaleTimeString("en-IN", { hour: "numeric", hour12: true })}`,
          count: orderDates.filter((stamp) => Math.floor(new Date(stamp).getHours() / 3) === hour / 3).length,
        };
      });
    }
    if (range === "week") {
      return Array.from({ length: 7 }, (_, index) => {
        const day = new Date(now);
        day.setHours(0, 0, 0, 0);
        day.setDate(day.getDate() - 6 + index);
        const key = getDayKey(day);
        return {
          key,
          label: day.toLocaleDateString("en-IN", { weekday: "short" }),
          detail: day.toLocaleDateString("en-IN", { day: "2-digit", month: "short" }),
          count: orderDates.filter((stamp) => getDayKey(new Date(stamp)) === key).length,
        };
      });
    }
    const firstMonth = new Date(now.getFullYear(), now.getMonth() - 11, 1);
    return Array.from({ length: 12 }, (_, index) => {
      const month = new Date(firstMonth.getFullYear(), firstMonth.getMonth() + index, 1);
      const key = `${month.getFullYear()}-${month.getMonth()}`;
      return {
        key,
        label: month.toLocaleDateString("en-IN", { month: "short" }),
        detail: month.toLocaleDateString("en-IN", { month: "long", year: "numeric" }),
        count: orderDates.filter((stamp) => {
          const date = new Date(stamp);
          return date.getFullYear() === month.getFullYear() && date.getMonth() === month.getMonth();
        }).length,
      };
    });
  }, [orderDates, range]);

  const total = points.reduce((sum, point) => sum + point.count, 0);
  const maxValue = Math.max(4, ...points.map((point) => point.count));
  const scale = Math.ceil(maxValue / 4) * 4;
  const left = 54;
  const right = 730;
  const top = 26;
  const baseline = 174;
  const chartHeight = baseline - top;
  const step = (right - left) / Math.max(points.length - 1, 1);
  const plotted = points.map((point, index) => ({ ...point, x: left + step * index, y: baseline - (point.count / scale) * chartHeight }));
  const linePath = plotted.reduce((path, point, index) => {
    if (index === 0) return `M ${point.x} ${point.y}`;
    const previous = plotted[index - 1];
    const previousPrevious = plotted[Math.max(0, index - 2)];
    const next = plotted[Math.min(plotted.length - 1, index + 1)];
    const controlOneX = previous.x + (point.x - previousPrevious.x) / 6;
    const controlOneY = previous.y + (point.y - previousPrevious.y) / 6;
    const controlTwoX = point.x - (next.x - previous.x) / 6;
    const controlTwoY = point.y - (next.y - previous.y) / 6;
    return `${path} C ${controlOneX} ${controlOneY}, ${controlTwoX} ${controlTwoY}, ${point.x} ${point.y}`;
  }, "");
  const areaPath = plotted.length ? `${linePath} L ${right} ${baseline} L ${left} ${baseline} Z` : "";
  const selected = activePoint === null ? null : plotted[activePoint];
  const tooltipX = selected ? Math.min(Math.max(selected.x - 58, left), right - 116) : left;
  const tooltipY = selected ? Math.max(5, selected.y - 56) : top;

  return (
    <div className="admin-orders-chart">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-[.6rem] font-extrabold uppercase tracking-[.17em] text-[#79915d]">ORDER ANALYTICS</p>
          <h2 className="mt-1 font-heading text-xl font-semibold tracking-[-.025em] text-[#173b25] sm:text-2xl">Orders overview</h2>
          <p className="mt-1 text-xs text-[#718071]">Orders placed during the selected period</p>
        </div>
        <div className="inline-flex rounded-full border border-[#e5e9db] bg-[#f8f8f0] p-1" role="group" aria-label="Select order chart period">
          {([["today", "Today"], ["week", "1 week"], ["year", "1 year"]] as const).map(([key, label]) => (
            <button key={key} type="button" onClick={() => setRange(key)} aria-pressed={range === key} className={`min-h-8 rounded-full px-3 text-[.68rem] font-bold transition duration-300 ${range === key ? "bg-[#174b2b] text-white shadow-[0_4px_12px_rgba(23,75,43,.2)]" : "text-[#73816e] hover:bg-white hover:text-[#285d30]"}`}>
              {label}
            </button>
          ))}
        </div>
      </div>

      <div className="mt-4 flex items-end justify-between gap-4">
        <div><p className="text-[.65rem] font-semibold text-[#788675]">{range === "today" ? "Today" : range === "week" ? "Last 7 days" : "Last 12 months"}</p><p className="mt-0.5 font-heading text-3xl font-semibold leading-none tabular-nums tracking-[-.045em] text-[#173b25]">{loading ? "…" : total}<span className="ml-2 font-body text-xs font-semibold tracking-normal text-[#7c8a76]">orders</span></p></div>
        {error && <p role="status" className="text-right text-[.68rem] text-[#9b5547]">{error}</p>}
      </div>

      <style>{`
        .admin-orders-chart { min-width: 0; }
        .admin-orders-line { stroke-dasharray: 1; stroke-dashoffset: 1; animation: admin-orders-draw 900ms cubic-bezier(.2,.75,.25,1) 80ms forwards; }
        .admin-orders-area { opacity: 0; animation: admin-orders-area-in 720ms ease 260ms forwards; }
        .admin-orders-point { cursor: crosshair; }
        .admin-orders-dot, .admin-orders-guide { transition: r 200ms ease, opacity 200ms ease; }
        .admin-orders-tooltip { pointer-events: none; animation: admin-orders-tooltip-in 180ms ease both; }
        @keyframes admin-orders-draw { to { stroke-dashoffset: 0; } }
        @keyframes admin-orders-area-in { to { opacity: 1; } }
        @keyframes admin-orders-tooltip-in { from { opacity: 0; transform: translateY(5px); } to { opacity: 1; transform: translateY(0); } }
        @media (prefers-reduced-motion: reduce) { .admin-orders-line, .admin-orders-area, .admin-orders-tooltip { animation: none; opacity: 1; stroke-dashoffset: 0; } }
      `}</style>
      <svg viewBox="0 0 760 226" className="mt-2 h-[205px] w-full overflow-visible sm:h-[225px]" role="img" aria-label={`Orders trend for ${range === "today" ? "today" : range === "week" ? "the last seven days" : "the last twelve months"}`}>
        <defs>
          <linearGradient id="orders-area-fill" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#79b944" stopOpacity=".27" /><stop offset="100%" stopColor="#79b944" stopOpacity=".015" /></linearGradient>
          <linearGradient id="orders-line-stroke" x1="0" y1="0" x2="1" y2="0"><stop offset="0%" stopColor="#8abf4f" /><stop offset="52%" stopColor="#4abd00" /><stop offset="100%" stopColor="#236b34" /></linearGradient>
          <filter id="orders-line-glow" x="-20%" y="-40%" width="140%" height="180%"><feGaussianBlur stdDeviation="3.5" result="blur" /><feComposite in="SourceGraphic" in2="blur" operator="over" /></filter>
        </defs>
        {[0, 1, 2, 3, 4].map((tick) => {
          const value = Math.round((scale / 4) * tick);
          const y = baseline - (value / scale) * chartHeight;
          return <g key={tick}><line x1={left} x2={right} y1={y} y2={y} stroke="#e8ecdf" strokeDasharray={tick === 0 ? "0" : "3 6"} /><text x="39" y={y + 3} textAnchor="end" fill="#84907d" fontSize="9" fontFamily="Manrope, sans-serif">{value}</text></g>;
        })}
        {selected && <rect x={Math.max(left, selected.x - step * .38)} y={top} width={Math.min(step * .76, right - Math.max(left, selected.x - step * .38))} height={chartHeight} rx="12" fill="#78b83b" opacity=".08" />}
        {!loading && plotted.length > 1 && <path d={areaPath} fill="url(#orders-area-fill)" className="admin-orders-area" />}
        {!loading && plotted.length > 1 && <path d={linePath} pathLength="1" fill="none" stroke="url(#orders-line-stroke)" strokeWidth="8" strokeLinecap="round" strokeLinejoin="round" opacity=".17" filter="url(#orders-line-glow)" />}
        {!loading && plotted.length > 1 && <path d={linePath} pathLength="1" fill="none" stroke="url(#orders-line-stroke)" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" className="admin-orders-line" />}
        {!loading && plotted.map((point, index) => {
          const bandWidth = Math.max(28, step);
          const bandX = Math.max(left, point.x - bandWidth / 2);
          return <g key={point.key} tabIndex={0} role="group" aria-label={`${point.label} ${point.detail}: ${point.count} orders`} onMouseEnter={() => setActivePoint(index)} onMouseLeave={() => setActivePoint(null)} onFocus={() => setActivePoint(index)} onBlur={() => setActivePoint(null)} className="admin-orders-point">
            <rect x={bandX} y={top} width={Math.min(bandWidth, right - bandX)} height={chartHeight} fill="transparent" />
            <line x1={point.x} x2={point.x} y1={point.y} y2={baseline} stroke="#4a9b35" strokeDasharray="3 5" opacity={selected?.key === point.key ? ".5" : "0"} className="admin-orders-guide" />
            <circle cx={point.x} cy={point.y} r={selected?.key === point.key ? "8" : "4.5"} fill="#fffdf8" stroke="#39832e" strokeWidth={selected?.key === point.key ? "3" : "2.5"} className="admin-orders-dot" />
            <text x={point.x} y="197" textAnchor="middle" fill="#586a55" fontSize="10" fontWeight="700" fontFamily="Manrope, sans-serif">{point.label}</text>
            <text x={point.x} y="212" textAnchor="middle" fill="#929b87" fontSize="8.5" fontFamily="Manrope, sans-serif">{range === "today" ? "" : point.detail}</text>
          </g>;
        })}
        {selected && <g className="admin-orders-tooltip"><rect x={tooltipX} y={tooltipY} width="116" height="42" rx="11" fill="#173b25" /><text x={tooltipX + 58} y={tooltipY + 17} textAnchor="middle" fill="#fff" fontSize="11" fontWeight="700" fontFamily="Manrope, sans-serif">{selected.count} {selected.count === 1 ? "order" : "orders"}</text><text x={tooltipX + 58} y={tooltipY + 32} textAnchor="middle" fill="#cfe8bc" fontSize="9" fontFamily="Manrope, sans-serif">{selected.detail}</text></g>}
        {loading && <text x="380" y="104" textAnchor="middle" fill="#718071" fontSize="12" fontFamily="Manrope, sans-serif">Loading order activity…</text>}
        {!loading && !error && total === 0 && <text x="380" y="92" textAnchor="middle" fill="#718071" fontSize="11" fontFamily="Manrope, sans-serif">No orders in this period yet</text>}
      </svg>
    </div>
  );
}

export default function AdminDashboard() {
  const [counts, setCounts] = useState<Counts>(emptyCounts);
  const [weekCounts, setWeekCounts] = useState<WeekCounts>(emptyCounts);
  const [products, setProducts] = useState<ProductRow[]>([]);
  const [enquiries, setEnquiries] = useState<EnquiryRow[]>([]);
  const [partners, setPartners] = useState<PartnerRow[]>([]);
  const [gallery, setGallery] = useState<GalleryRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [countsLoading, setCountsLoading] = useState(true);
  const [weekCountsLoading, setWeekCountsLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;

    async function loadDashboard() {
      if (!supabase) {
        setError("Supabase is not configured. Add the project URL and anon key.");
        setLoading(false);
        setCountsLoading(false);
        setWeekCountsLoading(false);
        return;
      }

      const since = new Date();
      since.setHours(0, 0, 0, 0);
      since.setDate(since.getDate() - 6);
      const sinceIso = since.toISOString();

      // Start both request groups together, but release the headline counts as
      // soon as their smaller queries finish instead of waiting for chart data.
      const countsPromise = Promise.all([
        supabase.from("products").select("id", { count: "exact", head: true }),
        supabase.from("enquiries").select("id", { count: "exact", head: true }),
        supabase.from("partner_leads").select("id", { count: "exact", head: true }),
        supabase.from("gallery_items").select("id", { count: "exact", head: true }),
      ]);
      const recentDataPromise = Promise.all([
        supabase.from("products").select("id,name_en,created_at").order("created_at", { ascending: false }).limit(2),
        supabase.from("enquiries").select("id,name,subject,created_at").order("created_at", { ascending: false }).limit(2),
        supabase.from("partner_leads").select("id,name,firm_name,created_at").order("created_at", { ascending: false }).limit(2),
        supabase.from("gallery_items").select("id,title_en,created_at").order("created_at", { ascending: false }).limit(2),
      ]);
      const weekCountsPromise = Promise.all([
        supabase.from("products").select("created_at").gte("created_at", sinceIso),
        supabase.from("enquiries").select("created_at").gte("created_at", sinceIso),
        supabase.from("partner_leads").select("created_at").gte("created_at", sinceIso),
        supabase.from("gallery_items").select("created_at").gte("created_at", sinceIso),
      ]);
      const [productsTotal, enquiriesTotal, partnersTotal, galleryTotal] = await countsPromise;

      if (!active) return;
      const countError = [productsTotal, enquiriesTotal, partnersTotal, galleryTotal].find((result) => result.error)?.error;
      if (countError) setError(countError.message);
      setCounts({
        products: productsTotal.count ?? 0,
        enquiries: enquiriesTotal.count ?? 0,
        partners: partnersTotal.count ?? 0,
        gallery: galleryTotal.count ?? 0,
      });
      setCountsLoading(false);

      const [productsWeek, enquiriesWeek, partnersWeek, galleryWeek] = await weekCountsPromise;
      if (!active) return;
      const weekError = [productsWeek, enquiriesWeek, partnersWeek, galleryWeek].find((result) => result.error)?.error;
      if (weekError) setError((current) => current || weekError.message);
      setWeekCounts({
        products: productsWeek.data?.length ?? 0,
        enquiries: enquiriesWeek.data?.length ?? 0,
        partners: partnersWeek.data?.length ?? 0,
        gallery: galleryWeek.data?.length ?? 0,
      });
      setWeekCountsLoading(false);

      const [recentProducts, recentEnquiries, recentPartners, recentGallery] = await recentDataPromise;
      if (!active) return;
      const recentError = [recentProducts, recentEnquiries, recentPartners, recentGallery].find((result) => result.error)?.error;
      if (recentError) setError((current) => current || recentError.message);
      setProducts((recentProducts.data ?? []) as ProductRow[]);
      setEnquiries((recentEnquiries.data ?? []) as EnquiryRow[]);
      setPartners((recentPartners.data ?? []) as PartnerRow[]);
      setGallery((recentGallery.data ?? []) as GalleryRow[]);
      setLoading(false);
    }

    void loadDashboard();
    return () => { active = false; };
  }, []);

  const activity = useMemo<ActivityRow[]>(() => [
    ...products.map((item) => ({ id: item.id, title: "New product added", detail: item.name_en, created_at: item.created_at, route: "/admin/products", kind: "product" })),
    ...enquiries.map((item) => ({ id: item.id, title: "New enquiry received", detail: item.subject || `Message from ${item.name}`, created_at: item.created_at, route: "/admin/enquiries", kind: "enquiry" })),
    ...partners.map((item) => ({ id: item.id, title: "Partner lead submitted", detail: item.firm_name || item.name, created_at: item.created_at, route: "/admin/partners", kind: "partner" })),
    ...gallery.map((item) => ({ id: item.id, title: "Gallery updated", detail: item.title_en || "New farm photo added", created_at: item.created_at, route: "/admin/gallery", kind: "gallery" })),
  ].sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()).slice(0, 4), [products, enquiries, partners, gallery]);

  const cards = [
    { label: "Products", value: counts.products, weekly: weekCounts.products, icon: Package, to: "/admin/products", image: productsBg },
    { label: "Enquiries", value: counts.enquiries, weekly: weekCounts.enquiries, icon: MessageCircle, to: "/admin/enquiries", image: enquiriesBg },
    { label: "Partner Leads", value: counts.partners, weekly: weekCounts.partners, icon: UsersRound, to: "/admin/partners", image: partnersBg },
    { label: "Gallery", value: counts.gallery, weekly: weekCounts.gallery, icon: ImageIcon, to: "/admin/gallery", image: galleryBg },
  ];

  function activityIcon(kind: string) {
    if (kind === "product") return <Package size={18} aria-hidden="true" />;
    if (kind === "enquiry") return <MessageCircle size={18} aria-hidden="true" />;
    if (kind === "partner") return <UsersRound size={18} aria-hidden="true" />;
    return <ImageIcon size={18} aria-hidden="true" />;
  }

  return (
    <section className="admin-dashboard mx-auto max-w-[1600px] space-y-4 sm:space-y-5">
      <div className="admin-dashboard-hero grid overflow-hidden rounded-[1.45rem] border border-[#e8e0cb] bg-[#faf5e8] shadow-[0_13px_35px_rgba(37,63,35,.08)] md:min-h-[255px] md:grid-cols-[.78fr_1.22fr]">
        <div className="relative isolate flex flex-col items-start justify-center overflow-hidden px-5 py-5 sm:px-7 sm:py-6 lg:px-8">
          <div aria-hidden="true" className="pointer-events-none absolute -bottom-10 right-0 -z-10 text-[#76a64b]/20"><Sprout size={150} strokeWidth={0.75} /></div>
          <p className="inline-flex items-center gap-2 text-[.62rem] font-extrabold uppercase tracking-[.19em] text-[#667f46] sm:text-[.68rem]">
            <Sprout size={15} className="text-[#4a9b21]" aria-hidden="true" /> Save Eco Organic
            <span className="ml-2 h-px w-10 bg-[#8cab68]" />
          </p>
          <h1 className="mt-2.5 text-[clamp(1.8rem,2.65vw,2.65rem)] leading-[.98] tracking-[-.05em]">
            <span className="block text-[#143b20]" style={{ fontFamily: "'Playfair Display', Georgia, serif", fontWeight: 600 }}>Welcome back,</span>
            <span className="block italic text-[#568f24]" style={{ fontFamily: "'Cormorant Garamond', Georgia, serif", fontWeight: 600 }}>Admin.</span>
          </h1>
          <p className="mt-2 max-w-[400px] font-heading text-[.95rem] italic leading-tight text-[#344b36] sm:text-base">Grow organic. Empower people.<br />Regenerate our earth.</p>
          <p className="mt-2 max-w-[410px] text-[.72rem] leading-5 text-[#64715e] sm:text-xs">Manage products, respond to enquiries, connect with partner leads and showcase life across your organic farms.</p>
          <Link to="/admin/products" className="admin-button group mt-3 inline-flex min-h-9 items-center gap-3 rounded-full bg-[#2f7a12] px-5 text-xs font-bold text-white shadow-[0_8px_18px_rgba(47,122,18,.2)] transition duration-300 hover:-translate-y-0.5 hover:bg-[#3a9016] hover:shadow-[0_12px_25px_rgba(47,122,18,.27)] sm:text-sm">
            Manage Products <ArrowRight size={16} className="transition-transform group-hover:translate-x-1" aria-hidden="true" />
          </Link>
        </div>

        <div className="admin-hero-photo group relative min-h-[215px] overflow-hidden md:min-h-[255px]">
          <img src={farmHero} alt="Farmer tending fresh organic crops" loading="lazy" className="absolute inset-0 size-full object-cover object-[center_43%] transition-transform duration-700 group-hover:scale-[1.035]" />
          <div aria-hidden="true" className="absolute inset-0 bg-gradient-to-r from-[#183c20]/65 via-[#153b20]/15 to-transparent" />
          <div className="absolute inset-y-0 left-0 flex max-w-[54%] flex-col justify-center px-5 py-6 text-white sm:px-8">
            <p className="text-[.62rem] font-bold uppercase tracking-[.21em] text-[#d9efad]">Daily operations</p>
            <h2 className="mt-3 font-heading text-2xl font-semibold leading-[1.05] tracking-[-.025em] sm:text-3xl">Farm to<br />admin control</h2>
            <ul className="mt-4 space-y-2 text-xs font-medium text-white/95 sm:text-sm">
              <li className="flex items-center gap-2"><span className="grid size-5 place-items-center rounded-full bg-[#8fc52e] text-[#143b20]">✓</span>Products updated</li>
              <li className="flex items-center gap-2"><span className="grid size-5 place-items-center rounded-full bg-[#8fc52e] text-[#143b20]">✓</span>Enquiries in progress</li>
              <li className="flex items-center gap-2"><span className="grid size-5 place-items-center rounded-full bg-[#8fc52e] text-[#143b20]">✓</span>Partner leads active</li>
            </ul>
          </div>
          <span aria-hidden="true" className="absolute bottom-0 left-0 h-1 w-full bg-gradient-to-r from-[#a8d638] via-[#4abd00] to-transparent" />
        </div>
      </div>

      {error && <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">Dashboard data could not be loaded: {error}</p>}

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {cards.map(({ label, value, weekly, icon: Icon, to, image }, index) => (
          <Link
            key={label}
            to={to}
            className="admin-dashboard-kpi group relative isolate flex min-h-[132px] overflow-hidden rounded-[1.2rem] border border-white/90 bg-[#f5efdf] p-4 shadow-[0_8px_22px_rgba(39,61,36,.11)] transition duration-300 hover:-translate-y-1 hover:shadow-[0_15px_30px_rgba(39,61,36,.18)] sm:min-h-[145px] sm:p-4"
            style={{ animationDelay: `${index * 90}ms` }}
          >
            <img src={image} alt="" aria-hidden="true" loading="lazy" className="admin-dashboard-kpi-photo absolute inset-0 -z-20 size-full object-cover object-center" />
            <span aria-hidden="true" className="absolute inset-0 -z-10 bg-gradient-to-r from-[#fff9e9]/95 via-[#fff9e9]/82 to-[#fff9e9]/10 transition duration-500 group-hover:from-[#fff9e9]/91 group-hover:via-[#fff9e9]/70" />
            <div className="relative z-10 flex w-full flex-col justify-between">
              <div className="flex items-center gap-2.5">
                <span className="grid size-9 place-items-center rounded-full border border-white/80 bg-[#f7f4e7]/90 text-[#173b25] shadow-sm transition duration-300 group-hover:rotate-[-5deg] group-hover:scale-110">
                  <Icon size={18} strokeWidth={1.8} aria-hidden="true" />
                </span>
                <span className="font-heading text-base font-semibold text-[#183b25] sm:text-lg">{label}</span>
              </div>
              <div className="flex items-end justify-between gap-2">
                <span className="font-heading text-[2.6rem] font-semibold leading-[.9] tracking-[-.05em] tabular-nums text-[#173b25] sm:text-5xl">
                  <CountUp value={value} loading={countsLoading} />
                </span>
                <span className="mb-1 inline-flex items-center gap-1 whitespace-nowrap rounded-full bg-white/75 px-2.5 py-1 text-[.68rem] font-bold tabular-nums text-[#397d1e] shadow-sm sm:text-xs">
                  <TrendingUp size={13} aria-hidden="true" /> +<CountUp value={weekly} loading={weekCountsLoading} /> this week
                </span>
              </div>
            </div>
          </Link>
        ))}
      </div>

      <div className="grid gap-4 xl:grid-cols-[1.18fr_.82fr]">
        <article className="admin-dashboard-panel min-w-0 rounded-[1.35rem] border border-[#ebe4d5] bg-[#fffdf8]/95 p-4 shadow-[0_8px_24px_rgba(39,61,36,.07)] sm:p-5">
          <OrdersTrendChart />
        </article>

        <article className="admin-dashboard-panel overflow-hidden rounded-[1.35rem] border border-[#ebe4d5] bg-[#fffdf8]/95 shadow-[0_8px_24px_rgba(39,61,36,.07)]">
          <div className="flex items-center justify-between gap-3 border-b border-[#ede7d9] px-4 py-4 sm:px-5">
            <div>
              <p className="text-[.6rem] font-extrabold uppercase tracking-[.17em] text-[#79915d]">Live from your site</p>
              <h2 className="mt-1 font-heading text-xl font-semibold tracking-[-.025em] text-[#173b25] sm:text-2xl">Activity timeline</h2>
            </div>
            <Link to="/admin/enquiries" className="group inline-flex shrink-0 items-center gap-1 text-xs font-bold text-[#397d1e] transition hover:text-[#4abd00]">View all <ArrowRight size={14} className="transition-transform group-hover:translate-x-1" /></Link>
          </div>

          {loading ? (
            <div className="space-y-3 p-5">{[0, 1, 2, 3].map((item) => <div key={item} className="h-12 animate-pulse rounded-lg bg-[#f4f3e9]" />)}</div>
          ) : activity.length ? (
            <ul className="divide-y divide-[#efe9dc] px-4 sm:px-5">
              {activity.map((item) => (
                <li key={`${item.kind}-${item.id}`}>
                    <Link to={item.route} className="admin-activity-row group flex min-h-[58px] items-center gap-3 py-2 transition hover:translate-x-0.5" style={{ animationDelay: `${activity.indexOf(item) * 65}ms` }}>
                    <span className="grid size-9 shrink-0 place-items-center rounded-full bg-[#eef2d7] text-[#254b2b] transition group-hover:bg-[#dcebbd]">{activityIcon(item.kind)}</span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-xs font-bold text-[#203d27] sm:text-sm">{item.title}</span>
                      <span className="mt-0.5 block truncate text-[.68rem] text-[#75806d]">{item.detail}</span>
                    </span>
                    <span className="shrink-0 text-[.62rem] text-[#7c806f] sm:text-xs">{formatActivityDate(item.created_at)}</span>
                    <ArrowUpRight size={14} className="shrink-0 text-[#8da173] transition group-hover:-translate-y-0.5 group-hover:translate-x-0.5" aria-hidden="true" />
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <div className="px-5 py-10 text-center">
              <span className="mx-auto grid size-10 place-items-center rounded-full bg-[#eef2d7] text-[#4b7f2b]"><ClipboardList size={18} /></span>
              <p className="mt-2 text-sm font-semibold text-[#36563c]">No recent activity yet</p>
              <p className="mt-1 text-xs text-[#849080]">New products, enquiries, partners and gallery items will appear here.</p>
            </div>
          )}

          <div className="grid grid-cols-2 gap-2 border-t border-[#ede7d9] bg-[#faf7ee] p-3 sm:grid-cols-4">
            <Link to="/admin/products" className="admin-quick-link"><Package size={14} /> Add product</Link>
            <Link to="/admin/enquiries" className="admin-quick-link"><MessageCircle size={14} /> View enquiries</Link>
            <Link to="/admin/partners" className="admin-quick-link"><UsersRound size={14} /> Partner leads</Link>
            <Link to="/admin/gallery" className="admin-quick-link"><ImageIcon size={14} /> Manage gallery</Link>
          </div>
        </article>
      </div>
    </section>
  );
}
