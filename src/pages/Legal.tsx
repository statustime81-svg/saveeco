import { useQuery } from "@tanstack/react-query";
import { Download, FileText } from "lucide-react";
import PublicPageLayout from "../components/layout/PublicPageLayout";
import { useCertificates } from "../hooks/useCertificates";
import { supabase } from "../lib/supabase";

type LegalDocument = {
  id: string;
  title_en: string;
  description_en: string | null;
  document_url: string;
  sort_order: number;
};

function documentKind(url: string) {
  const path = url.split("?")[0].toLowerCase();
  if (path.endsWith(".pdf")) return "PDF";
  if (path.endsWith(".docx")) return "DOCX";
  if (path.endsWith(".doc")) return "DOC";
  if (/\.(png|jpe?g|webp)$/i.test(path)) return "IMAGE";
  return "FILE";
}

function getDownloadUrl(document: LegalDocument) {
  try {
    const url = new URL(document.document_url);
    if (url.hostname.endsWith(".supabase.co") && url.pathname.includes("/storage/v1/object/")) {
      const extension = documentKind(document.document_url).toLowerCase();
      const safeTitle = document.title_en.trim().replace(/[^a-z0-9_-]+/gi, "-") || "document";
      url.searchParams.set("download", `${safeTitle}.${extension}`);
    }
    return url.toString();
  } catch {
    return document.document_url;
  }
}

function DocumentPreview({ document }: { document: LegalDocument }) {
  const kind = documentKind(document.document_url);

  if (kind === "PDF") {
    return <iframe title={`${document.title_en} preview`} src={`${document.document_url}#toolbar=0&navpanes=0&scrollbar=0`} className="h-full w-full bg-white" />;
  }

  if (kind === "IMAGE") {
    return <img src={document.document_url} alt={`${document.title_en} preview`} className="h-full w-full object-contain p-3" loading="lazy" />;
  }

  return (
    <div className="flex h-full items-center justify-center gap-4 px-5">
      <div className="relative grid h-[104px] w-[80px] place-items-center rounded-lg border border-[#dce7d5] bg-white shadow-[0_6px_14px_rgba(28,57,34,.08)]">
        <FileText size={30} strokeWidth={1.6} className="text-[#4b9637]" aria-hidden="true" />
        <span className="absolute -bottom-2 rounded-full bg-[#17652b] px-2 py-0.5 text-[9px] font-extrabold tracking-wide text-white">{kind}</span>
        <span className="absolute left-3 right-3 top-3 h-1 rounded-full bg-[#edf4e8]" />
        <span className="absolute left-3 right-3 top-7 h-1 rounded-full bg-[#edf4e8]" />
        <span className="absolute left-3 right-5 top-11 h-1 rounded-full bg-[#edf4e8]" />
      </div>
      <div className="max-w-[130px]">
        <p className="text-[10px] font-bold uppercase tracking-[.16em] text-[#6d9252]">Document preview</p>
        <p className="mt-1 text-xs leading-5 text-[#788675]">Open or download the original file to read it.</p>
      </div>
    </div>
  );
}

export default function Legal() {
  const { data: certificates = [] } = useCertificates();
  const { data: documents = [], isLoading, isError } = useQuery({
    queryKey: ["legal-documents"],
    queryFn: async (): Promise<LegalDocument[]> => {
      if (!supabase) return [];
      const { data, error } = await (supabase as any)
        .from("legal_documents")
        .select("id,title_en,description_en,document_url,sort_order")
        .eq("is_active", true)
        .order("sort_order", { ascending: true });
      if (error) throw error;
      return (data ?? []) as LegalDocument[];
    },
    retry: false,
  });

  return (
    <PublicPageLayout>
      <section className="bg-[#eff8e7] px-5 py-14 sm:px-8 sm:py-16 lg:py-20">
        <div className="mx-auto max-w-site">
          <p className="text-sm font-semibold uppercase tracking-[.16em] text-[#398e17]">Save Eco Organic</p>
          <h1 className="mt-4 leading-[.98] tracking-[-.045em]">
            <span className="saveeco-title-main block text-[clamp(2.5rem,5vw,4.5rem)]">Legal</span>
            <span className="saveeco-title-accent block text-[clamp(2.4rem,4.7vw,4.2rem)]">Documents</span>
          </h1>
          <p className="mt-5 max-w-2xl text-base leading-7 text-[#657363] sm:text-lg">View and download Save Eco Organic policies, certificates and other official documents.</p>
        </div>
      </section>

      <section className="mx-auto max-w-site px-5 py-12 sm:px-8 sm:py-16">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className="text-xs font-bold uppercase tracking-[.15em] text-[#6d9252]">Official files</p>
            <h2 className="mt-1 font-heading text-2xl font-semibold text-[#153b25] sm:text-3xl">Company documents</h2>
          </div>
          <span className="text-sm text-[#7b8778]">{documents.length} {documents.length === 1 ? "document" : "documents"}</span>
        </div>

        {isLoading && <p className="mt-5 text-sm text-[#657363]">Loading legal documents…</p>}
        {!isLoading && !isError && documents.length > 0 && (
          <div className="mt-5 grid grid-cols-1 items-start gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {documents.map((document) => (
              <article key={document.id} className="group min-w-0 overflow-hidden rounded-2xl border border-[#e2eadb] bg-white shadow-[0_8px_24px_rgba(20,59,32,.045)] transition duration-200 hover:-translate-y-1 hover:border-[#b8d99e] hover:shadow-[0_14px_30px_rgba(20,59,32,.09)]">
                <div className="relative h-36 overflow-hidden border-b border-[#e7eee1] bg-[linear-gradient(145deg,#f1f7eb,#e7f1df)]">
                  <DocumentPreview document={document} />
                  <span className="absolute right-2.5 top-2.5 rounded-full border border-white/80 bg-white/90 px-2 py-1 text-[9px] font-bold tracking-wide text-[#477b3b] shadow-sm">{documentKind(document.document_url)}</span>
                </div>
                <div className="p-4">
                  <h3 className="truncate font-heading text-base font-semibold text-[#153b25]" title={document.title_en}>{document.title_en}</h3>
                  {document.description_en && <p className="mt-1.5 line-clamp-2 min-h-9 text-xs leading-[1.15rem] text-[#687768]">{document.description_en}</p>}
                  <div className="mt-3 flex flex-wrap gap-2">
                    <a href={document.document_url} target="_blank" rel="noreferrer" className="inline-flex min-h-9 items-center gap-2 rounded-full bg-[#17652b] px-3.5 text-xs font-semibold text-white transition hover:bg-[#125523]">
                      <FileText size={14} aria-hidden="true" /> View
                    </a>
                    <a href={getDownloadUrl(document)} download className="inline-flex min-h-9 items-center gap-2 rounded-full border border-[#cbdcc1] bg-white px-3.5 text-xs font-semibold text-[#17652b] transition hover:border-[#9fc98d] hover:bg-[#f5faef]">
                      <Download size={14} aria-hidden="true" /> Download
                    </a>
                  </div>
                </div>
              </article>
            ))}
          </div>
        )}

        {!isLoading && (isError || documents.length === 0) && certificates.length === 0 && (
          <div className="mt-6 rounded-2xl border border-dashed border-[#d9e4d1] bg-white p-8 text-center text-sm text-[#7b8778]">No legal documents are available right now.</div>
        )}

        {certificates.length > 0 && (
          <section className="mt-12">
            <p className="text-xs font-bold uppercase tracking-[.15em] text-[#6d9252]">Certifications</p>
            <h2 className="mt-1 font-heading text-2xl font-semibold text-[#153b25] sm:text-3xl">Quality and company certificates</h2>
            <div className="mt-5 grid gap-4 sm:grid-cols-2">
              {certificates.map((certificate) => (
                <article key={certificate.id} className="rounded-2xl border border-[#e2eadb] bg-white p-5 shadow-[0_8px_24px_rgba(20,59,32,.045)] sm:p-6">
                  <span className="grid size-11 place-items-center rounded-xl bg-[#eff8e7] text-[#398e17]"><FileText size={21} aria-hidden="true" /></span>
                  <h3 className="mt-4 font-heading text-lg font-semibold text-[#153b25]">{certificate.title}</h3>
                  {certificate.issuer && <p className="mt-2 text-sm text-[#687768]">Issuer: {certificate.issuer}</p>}
                  {certificate.number && <p className="mt-1 text-sm text-[#687768]">Certificate number: {certificate.number}</p>}
                  {certificate.pdf_url && (
                    <div className="mt-4 flex flex-wrap gap-3">
                      <a href={certificate.pdf_url} target="_blank" rel="noreferrer" className="inline-flex min-h-9 items-center gap-2 rounded-full bg-[#17652b] px-3.5 text-xs font-semibold text-white transition hover:bg-[#125523]"><FileText size={14} /> View</a>
                      <a href={certificate.pdf_url} download className="inline-flex min-h-9 items-center gap-2 rounded-full border border-[#cbdcc1] bg-white px-3.5 text-xs font-semibold text-[#17652b] transition hover:border-[#9fc98d] hover:bg-[#f5faef]"><Download size={14} /> Download</a>
                    </div>
                  )}
                </article>
              ))}
            </div>
          </section>
        )}
      </section>
    </PublicPageLayout>
  );
}
