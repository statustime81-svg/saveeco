import AdminResourcePage, {
  type AdminField,
} from "../../components/admin/AdminResourcePage";

const fields: AdminField[] = [
  {
    key: "title_en",
    label: "Certificate title (English)",
    required: true,
    placeholder: "e.g. ISO 9001:2015 Certificate",
  },
  {
    key: "issuer",
    label: "Issuer",
    placeholder: "e.g. Government of India",
  },
  {
    key: "certificate_number",
    label: "Certificate number",
    placeholder: "Optional",
  },
  {
    key: "image_url",
    label: "Certificate preview image (optional)",
    type: "image",
  },
  {
    key: "document_url",
    label: "Certificate PDF (optional)",
    type: "document",
  },
  {
    key: "sort_order",
    label: "Display order",
    type: "number",
    defaultValue: "0",
  },
  {
    key: "is_active",
    label: "Visible on website",
    type: "checkbox",
    defaultValue: true,
  },
];

export default function AdminCertificates() {
  return (
    <AdminResourcePage
      table="certificates"
      title="Certificates"
      description="Add a certificate image and upload its PDF copy if available."
      fields={fields}
      orderBy="sort_order"
    />
  );
}