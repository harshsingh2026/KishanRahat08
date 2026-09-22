import assert from "node:assert/strict";
import { FAQ_CATEGORIES, FAQ_ITEMS } from "../../client/src/data/faqData.js";

async function runTests() {
  console.log("════════════════════════════════════════════════════════════════════");
  console.log("▶ RUNNING HELP & FAQ SEARCH, CATEGORIES & I18N TEST SUITE");
  console.log("════════════════════════════════════════════════════════════════════\n");

  // 1. Verify all 10 required domains are present
  console.log("▶ Test 1: Verify all 10 Required FAQ Domains");
  const requiredCategories = [
    "registration",
    "buying",
    "selling",
    "orders",
    "payments",
    "delivery",
    "escrow",
    "quality",
    "account",
    "complaints",
  ];

  const categoryIds = FAQ_CATEGORIES.map((c) => c.id);
  for (const reqCat of requiredCategories) {
    assert.ok(categoryIds.includes(reqCat), `Missing FAQ category: ${reqCat}`);
    const itemsInCat = FAQ_ITEMS.filter((f) => f.category === reqCat);
    assert.ok(itemsInCat.length > 0, `No FAQ items defined for category: ${reqCat}`);
  }
  console.log("  [PASS] All 10 domain categories exist with comprehensive question items.\n");

  // 2. Verify Multilingual / i18n Translations on All FAQ Items
  console.log("▶ Test 2: Multilingual Translations Availability (English, Hindi, etc.)");
  for (const item of FAQ_ITEMS) {
    assert.ok(item.question.en, `Item ${item.id} missing English question`);
    assert.ok(item.question.hi, `Item ${item.id} missing Hindi question`);
    assert.ok(item.answer.en, `Item ${item.id} missing English answer`);
    assert.ok(item.answer.hi, `Item ${item.id} missing Hindi answer`);
  }
  console.log("  [PASS] Every FAQ item includes full English and Hindi translations.\n");

  // 3. Test Search Logic
  console.log("▶ Test 3: Search Functionality Across Keywords");
  function searchFaqs(query, category = "all") {
    const q = query.trim().toLowerCase();
    return FAQ_ITEMS.filter((item) => {
      if (category !== "all" && item.category !== category) return false;
      if (!q) return true;
      const questionText = Object.values(item.question).join(" ").toLowerCase();
      const answerText = Object.values(item.answer).join(" ").toLowerCase();
      const catMatch = item.category.toLowerCase().includes(q);
      return questionText.includes(q) || answerText.includes(q) || catMatch;
    });
  }

  // Search "Escrow" (English)
  const escrowResults = searchFaqs("Escrow");
  assert.ok(escrowResults.length > 0, "Search for 'Escrow' should return results");
  assert.ok(escrowResults.some((f) => f.category === "escrow"));

  // Search "एस्क्रो" (Hindi)
  const hindiEscrowResults = searchFaqs("एस्क्रो");
  assert.ok(hindiEscrowResults.length > 0, "Search for Hindi 'एस्क्रो' should return results");

  // Search "video call" (Buying domain)
  const videoResults = searchFaqs("video call");
  assert.ok(videoResults.length > 0, "Search for 'video call' should return results");

  // Search "complaint" (Complaints domain)
  const complaintResults = searchFaqs("complaint");
  assert.ok(complaintResults.length > 0, "Search for 'complaint' should return results");
  console.log("  [PASS] Search successfully matches English, Hindi, and domain keywords.\n");

  // 4. Test Category Filtering
  console.log("▶ Test 4: Category Filtering");
  const paymentFaqs = searchFaqs("", "payments");
  assert.ok(paymentFaqs.length > 0);
  assert.ok(paymentFaqs.every((f) => f.category === "payments"));

  const qualityFaqs = searchFaqs("", "quality");
  assert.ok(qualityFaqs.length > 0);
  assert.ok(qualityFaqs.every((f) => f.category === "quality"));
  console.log("  [PASS] Category filtering accurately isolates domain-specific FAQs.\n");

  // 5. Test Language Switching & Localization Fallbacks
  console.log("▶ Test 5: Dynamic Language Switching Resolution");
  function getLocalizedText(obj, lang) {
    if (!obj) return "";
    if (typeof obj === "string") return obj;
    return obj[lang] || obj["hi"] || obj["en"] || Object.values(obj)[0] || "";
  }

  const sample = FAQ_ITEMS[0];
  const textEn = getLocalizedText(sample.question, "en");
  const textHi = getLocalizedText(sample.question, "hi");
  const textOr = getLocalizedText(sample.question, "or");
  const textMr = getLocalizedText(sample.question, "mr");

  assert.notStrictEqual(textEn, textHi, "English and Hindi texts must differ");
  assert.ok(textEn.includes("register as a Farmer"));
  assert.ok(textHi.includes("पंजीकरण"));
  assert.ok(textOr.includes("ପଞ୍ଜୀକରଣ"));
  assert.ok(textMr.includes("नोंदणी"));
  console.log("  [PASS] Dynamic localization switching verified across all supported languages.\n");

  console.log("════════════════════════════════════════════════════════════════════");
  console.log("🎉 ALL HELP & FAQ TESTS PASSED SUCCESSFULLY!");
  console.log("════════════════════════════════════════════════════════════════════");
}

runTests().catch((err) => {
  console.error("❌ Test Failed:", err);
  process.exit(1);
});
