// Algo 2.0 goal categories and their attribute options, shared between the
// World Ranking Weights (v2) page and the Destination Comparison page.

// The Master Panel naming uses `financialStability`, while the calc engine
// key is `financialStabilityLowRisk` — the alias below keeps the UI copy
// stable while calculating with the real formula.
export const CATEGORY_DEFINITIONS = {
  world: {
    label: "World Ranking (9 Pillars)",
    attributes: [
      "bestForNomads",
      "mostAffordable",
      "safestCities",
      "easyVisaLongStay",
      "strongNomadCommunity",
      "healthcareFriendly",
      "startupBusinessOpportunities",
      "cleanAirEnvironment",
      "bestWorkInfrastructure",
    ],
  },
  savings: {
    label: "Increase Your Savings (6)",
    attributes: [
      "maximumSavings",
      "lowTaxation",
      "purchasingPower",
      "financialStability",
      "startupSetupCost",
      "balancedFinancialLifestyle",
    ],
  },
  remote: {
    label: "Work From Anywhere (6)",
    attributes: [
      "bestForRemoteWorkSetup",
      "mostAffordable",
      "bestConnectedCitiesFlights",
      "strongNomadCommunity",
      "fastInternetCities",
      "bestWorkInfrastructure",
    ],
  },
  career: {
    label: "Advance Your Career (8)",
    attributes: [
      "startupEcosystems",
      "remoteJobOpportunities",
      "techTalentDensity",
      "startupFundingSupport",
      "ventureCapitalPresence",
      "founderNomads",
      "balancedCareerGrowth",
      "conferencesEvents",
    ],
  },
  community: {
    label: "Find Your Community (9)",
    attributes: [
      "socialPartyLifestyle",
      "chillWellnessLifestyle",
      "adventureExploration",
      "strongNomadCommunity",
      "soloNomads",
      "coupleFriendlyLifestyle",
      "femaleFriendlyLifestyle",
      "familyFriendlyLifestyle",
      "founderNomads",
    ],
  },
};

export const ATTRIBUTE_KEY_ALIASES = {
  financialStability: "financialStabilityLowRisk",
};

export const ATTRIBUTE_LABEL_OVERRIDES = {
  financialStabilityLowRisk: "Financial Stability",
  easyVisaLongStay: "Easy Visa & Long Stay",
  startupBusinessOpportunities: "Startup Business Opportunities",
};

export const resolveAttributeKey = (key) => ATTRIBUTE_KEY_ALIASES[key] || key;

export const titleCaseAttributeKey = (key) =>
  (key || "")
    .replace(/([A-Z])/g, " $1")
    .replace(/^./, (char) => char.toUpperCase())
    .trim();

export const getAttributeLabel = (key) =>
  ATTRIBUTE_LABEL_OVERRIDES[key] || titleCaseAttributeKey(key);
