import test from "node:test";
import assert from "node:assert/strict";
import { keepShownFaqs } from "./draftFaqs.js";

test("drops disabled and unanswered FAQs, on the site and on each service page", () => {
  const good = { question: "Q", answer: "A" };
  const faqs = [good, { question: "Q", answer: "  " }, { question: "Q", answer: "A", enabled: false }];
  assert.deepEqual(
    keepShownFaqs({
      title: "T",
      faqs,
      productDropdownPages: [{ slug: "desk", faqs }, { slug: "room" }],
      productPages: [{ faqs }],
    }),
    {
      title: "T",
      faqs: [good],
      productDropdownPages: [{ slug: "desk", faqs: [good] }, { slug: "room" }],
      productPages: [{ faqs: [good] }],
    },
  );
  assert.equal(keepShownFaqs(null), null);
});
