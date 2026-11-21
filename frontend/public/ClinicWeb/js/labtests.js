buildLayout("labtests.html", "كتالوج الفحوصات");
const CATS = [
  "دم",
  "كيمياء حيوية",
  "هرمونات",
  "مناعة",
  "بول",
  "أحياء دقيقة",
  "أخرى",
].map((x) => ({ value: x, label: x }));
const usedT = (id) =>
  DB.get("labreqs").some((r) =>
    r.items.some((i) => String(i.test) === String(id)),
  );
initCrud({
  table: "labtests",
  single: "فحص",
  newTitle: "فحص جديد",
  icon: "flask",
  writePerm: "labtests.write",
  fields: [
    { key: "name", label: "اسم الفحص", required: true },
    {
      key: "category",
      label: "التصنيف",
      type: "select",
      options: CATS,
      valueType: "string",
      required: true,
    },
    {
      key: "kind",
      label: "نوع النتيجة",
      type: "select",
      options: [
        { value: "num", label: "رقمية" },
        { value: "text", label: "نصية" },
      ],
      valueType: "string",
      required: true,
      render: (v) => (v === "text" ? "نصية" : "رقمية"),
    },
    { key: "unit", label: "الوحدة" },
    {
      key: "low",
      label: "الحد الأدنى الطبيعي",
      type: "number",
      showIf: { key: "kind", value: "num" },
      render: (v, r) => esc(rangeText(r)),
    },
    {
      key: "high",
      label: "الحد الأعلى الطبيعي",
      type: "number",
      table: false,
      showIf: { key: "kind", value: "num" },
    },
    { key: "price", label: "السعر", type: "number", render: (v) => money(v) },
    { key: "active", label: "مفعّل", type: "checkbox" },
  ],
  validate: (o) =>
    o.kind === "num" && Number(o.high) <= Number(o.low)
      ? { msg: "الحد الأعلى يجب أن يكون أكبر من الحد الأدنى", key: "high" }
      : o.price < 0
        ? { msg: "السعر غير صحيح", key: "price" }
        : null,
  canDelete: (r) =>
    usedT(r.id)
      ? "لا يمكن حذف فحص مطلوب في طلبات سابقة — عطّله بدلاً من ذلك"
      : "",
});
