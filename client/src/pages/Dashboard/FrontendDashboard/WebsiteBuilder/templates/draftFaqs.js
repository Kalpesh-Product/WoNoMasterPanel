const isShown = (faq) =>
  faq?.enabled !== false && Boolean(String(faq?.question || "").trim() && String(faq?.answer || "").trim());

/** Drops disabled and unanswered FAQs as the draft loads, so no template has to filter them itself. */
export const keepShownFaqs = (site) => {
  if (!site || typeof site !== "object") return site;
  const filterFaqs = (holder) =>
    Array.isArray(holder?.faqs) ? { ...holder, faqs: holder.faqs.filter(isShown) } : holder;
  const next = { ...filterFaqs(site) };
  for (const key of ["productPages", "productDropdownPages"]) {
    if (Array.isArray(next[key])) next[key] = next[key].map(filterFaqs);
  }
  return next;
};
