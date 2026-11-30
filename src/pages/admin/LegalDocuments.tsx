import AdminResourcePage, { type AdminField } from "../../components/admin/AdminResourcePage";

const fields: AdminField[] = [
  { key: "title_en", label: "Document title", required: true, placeholder: "e.g. Privacy Policy PDF" },
  { key: "description_en", label: "Description", type: "textarea", placeholder: "Short details about this document" },
  { key: "document_url", label: "Document file (PDF, DOC, DOCX)", type: "document", required: true },
  { key: "sort_order", label: "Display order", type: "number", defaultValue: "0" },
  { key: "is_active", label: "Show on Legal page", type: "checkbox", defaultValue: true },
];

export default function AdminLegalDocuments() {
  return (
    <AdminResourcePage
      table="legal_documents"
      title="Legal documents"
      description="Upload and manage public documents shown on the website’s Legal page. Supported files: PDF, DOC and DOCX."
      fields={fields}
      orderBy="sort_order"
    />
  );
}
