const path = require('path');

async function runTests() {
  const shared = await import('../shared/index.mjs');
  const { translations, translate, supportedLanguages } = shared;

  const languages = supportedLanguages.map(l => l.code);
  console.log('Supported languages to test:', languages);

  const testSuites = [
    {
      dashboard: "Farmer Dashboard",
      keys: [
        "dashboardTitle",
        "roleFarmer",
        "farmerHubTitle",
        "farmerHubSubtitle",
        "openFeature",
        "backToFarmerHub",
        "featFarmerProduceTitle",
        "featFarmerProduceDesc",
        "featFarmerProduceTag",
        "featFarmerMarketTitle",
        "featFarmerMarketDesc",
        "featFarmerMarketTag",
        "featFarmerRequirementsTitle",
        "featFarmerRequirementsDesc",
        "featFarmerRequirementsTag",
        "featFarmerContractsTitle",
        "featFarmerContractsDesc",
        "featFarmerContractsTag",
        "featFarmerDeliveryTitle",
        "featFarmerDeliveryDesc",
        "featFarmerDeliveryTag",
        "featFarmerGradingTitle",
        "featFarmerGradingDesc",
        "featFarmerGradingTag",
        "frContractsTitle",
        "frContractsDesc",
        "frNoContracts"
      ]
    },
    {
      dashboard: "Wholesaler Dashboard",
      keys: [
        "buyerDashboardTitle",
        "roleBuyer",
        "wholesalerHubTitle",
        "wholesalerHubSubtitle",
        "openFeature",
        "backToWholesalerHub",
        "featWsRfqTitle",
        "featWsRfqDesc",
        "featWsRfqTag",
        "featWsContractTitle",
        "featWsContractDesc",
        "featWsContractTag",
        "featWsClusterTitle",
        "featWsClusterDesc",
        "featWsClusterTag",
        "featWsLogisticsTitle",
        "featWsLogisticsDesc",
        "featWsLogisticsTag",
        "wsRfqTitle",
        "wsForwardContractsTitle"
      ]
    },
    {
      dashboard: "Retailer / Consumer Dashboard",
      keys: [
        "retailerDashboardTitle",
        "roleRetailer",
        "retailerHubTitle",
        "retailerHubSubtitle",
        "openFeature",
        "backToRetailerHub",
        "featRetSourcingTitle",
        "featRetSourcingDesc",
        "featRetSourcingTag",
        "featRetFeedTitle",
        "featRetFeedDesc",
        "featRetFeedTag",
        "featRetGroupbuyTitle",
        "featRetGroupbuyDesc",
        "featRetGroupbuyTag",
        "featRetFairpriceTitle",
        "featRetFairpriceDesc",
        "featRetFairpriceTag",
        "featRetReputationTitle",
        "featRetReputationDesc",
        "featRetReputationTag",
        "wreTitle",
        "wreTrustScore"
      ]
    },
    {
      dashboard: "Logistics Dashboard",
      keys: [
        "logisticsDashboardTitle",
        "roleLogistics",
        "logisticsHubTitle",
        "logisticsHubSubtitle",
        "openFeature",
        "backToLogisticsHub",
        "featLogPricingTitle",
        "featLogPricingDesc",
        "featLogPricingTag",
        "featLogBackhaulTitle",
        "featLogBackhaulDesc",
        "featLogBackhaulTag",
        "featLogNavTitle",
        "featLogNavDesc",
        "featLogNavTag",
        "lfcTitle",
        "lfcDistance",
        "bmeTitle",
        "tnTurnByTurn"
      ]
    },
    {
      dashboard: "Admin Dashboard",
      keys: [
        "roleAdmin",
        "adminHubTitle",
        "adminHubSubtitle",
        "openFeature",
        "backToAdminHub",
        "featAdminAnalyticsTitle",
        "featAdminAnalyticsDesc",
        "featAdminAnalyticsTag",
        "featAdminVerifTitle",
        "featAdminVerifDesc",
        "featAdminVerifTag",
        "featAdminDisputesTitle",
        "featAdminDisputesDesc",
        "featAdminDisputesTag",
        "featAdminMandiTitle",
        "featAdminMandiDesc",
        "featAdminMandiTag",
        "featureComingSoon"
      ]
    }
  ];

  let totalTests = 0;
  let passedTests = 0;
  let failedTests = 0;

  const results = {};

  for (const suite of testSuites) {
    results[suite.dashboard] = {};
    for (const lang of languages) {
      let suiteLangPass = true;
      const failures = [];

      for (const key of suite.keys) {
        totalTests++;
        const translated = translate(lang, key);
        if (!translated || typeof translated !== 'string' || translated.trim() === '') {
          suiteLangPass = false;
          failures.push({ key, reason: 'empty_or_missing' });
        }
      }

      if (suiteLangPass) {
        passedTests++;
        results[suite.dashboard][lang] = "PASS";
      } else {
        failedTests++;
        results[suite.dashboard][lang] = `FAIL (${failures.length} errors: ${failures.map(f => f.key).join(', ')})`;
      }
    }
  }

  console.log('\n=== DASHBOARD TRANSLATION TEST REPORT ===\n');
  for (const [dash, langMap] of Object.entries(results)) {
    console.log(`[${dash}]`);
    for (const [lang, status] of Object.entries(langMap)) {
      console.log(`  ${lang.toUpperCase()}: ${status}`);
    }
  }

  console.log(`\nSummary: ${passedTests}/${passedTests + failedTests} language-dashboard suites PASSED (${totalTests} total assertions).`);

  if (failedTests > 0) {
    process.exit(1);
  }
}

runTests().catch(err => {
  console.error(err);
  process.exit(1);
});
