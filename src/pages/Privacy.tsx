import { FileText, LockKeyhole, Mail, ShieldCheck } from "lucide-react";
import PublicPageLayout from "../components/layout/PublicPageLayout";
import { siteConfig } from "../lib/siteConfig";

const sections = [
  {
    number: "01",
    title: "Information submitted through forms",
    Icon: FileText,
    body: "Contact and partner forms may request information such as your name, phone number, email address and message. Product enquiries may also include the product you are asking about.",
  },
  {
    number: "02",
    title: "How submitted information is used",
    Icon: ShieldCheck,
    body: "Save Eco uses the information you submit to respond to contact, product and partnership enquiries and to follow up on your request.",
  },
  {
    number: "03",
    title: "Access to enquiry records",
    Icon: LockKeyhole,
    body: "Personal enquiry records are intended for access by authorised Save Eco administrators who need them to respond to your request.",
  },
];

export default function Privacy() {
  return (
    <PublicPageLayout>
      <main className="bg-[#f8faf4] px-5 py-10 sm:px-8 sm:py-14 lg:py-16">
        <article className="mx-auto max-w-4xl">
          <header className="relative overflow-hidden rounded-[28px] border border-[#e3eadc] bg-white px-6 py-8 shadow-[0_12px_35px_rgba(28,57,34,.045)] sm:px-10 sm:py-10">
            <div aria-hidden="true" className="absolute -right-12 -top-20 size-64 rounded-full bg-[#f0f7e9]" />
            <div className="relative">
              <p className="flex items-center gap-2 text-xs font-bold uppercase tracking-[.18em] text-[#43813a]">
                <span className="h-px w-7 bg-[#63a83d]" /> Privacy
              </p>
              <h1 className="mt-3 font-heading text-5xl font-semibold leading-[.98] tracking-tight sm:text-6xl">
                <span className="block text-[#153b25]">Privacy</span>
                <span className="mt-1 block font-normal italic text-[#5b982f]">Policy</span>
              </h1>
              <p className="mt-4 max-w-2xl text-base leading-7 text-[#6c7969] sm:text-lg">
                This page explains what information you may share through Save Eco website forms and how it is used to respond to your enquiry.
              </p>
              <div className="mt-6 inline-flex items-center gap-2 rounded-full border border-[#e4ecdc] bg-[#f7faf3] px-3.5 py-2 text-xs font-semibold text-[#53714c]">
                <ShieldCheck size={15} aria-hidden="true" /> Your enquiry information is handled by Save Eco
              </div>
            </div>
          </header>

          <div className="mt-5 grid gap-4">
            {sections.map(({ number, title, Icon, body }) => (
              <section key={number} className="rounded-2xl border border-[#e5ebdf] bg-white p-5 shadow-[0_4px_16px_rgba(28,57,34,.025)] sm:p-7">
                <div className="flex items-start gap-4">
                  <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-[#eff7e8] text-[#43813a]">
                    <Icon size={19} aria-hidden="true" />
                  </span>
                  <div>
                    <p className="text-[10px] font-bold tracking-[.16em] text-[#8ba17c]">{number}</p>
                    <h2 className="mt-1 font-heading text-xl font-semibold text-[#153b25] sm:text-2xl">{title}</h2>
                    <p className="mt-2 max-w-3xl text-sm leading-7 text-[#687768] sm:text-base">{body}</p>
                  </div>
                </div>
              </section>
            ))}
          </div>

          <section className="mt-5 flex flex-col gap-4 rounded-2xl border border-[#dce8d2] bg-[#eef6e8] p-5 sm:flex-row sm:items-center sm:justify-between sm:p-7">
            <div>
              <p className="text-xs font-bold uppercase tracking-[.15em] text-[#628053]">Need help?</p>
              <h2 className="mt-1 font-heading text-xl font-semibold text-[#153b25] sm:text-2xl">Privacy questions</h2>
              <p className="mt-1 text-sm leading-6 text-[#687768]">Contact Save Eco Organic if you have a question about the information you submitted.</p>
            </div>
            <a href={`mailto:${siteConfig.email}`} className="inline-flex min-h-11 shrink-0 items-center justify-center gap-2 rounded-full bg-[#17652b] px-5 text-sm font-semibold text-white transition hover:bg-[#125523]">
              <Mail size={16} aria-hidden="true" /> {siteConfig.email}
            </a>
          </section>
        </article>
      </main>
    </PublicPageLayout>
  );
}
