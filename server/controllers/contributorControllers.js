const { Readable } = require("stream");
const csvParser = require("csv-parser");
const Contributor = require("../models/Contributor");

const CONTRIBUTION_TYPES = ["Blogger", "News Writer"];

const escapeRegex = (value = "") =>
  value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const getContributors = async (req, res) => {
  try {
    const { contributionType, page, limit, search, status, continent, country, state } = req.query;

    const baseFilter = {};
    if (contributionType) baseFilter.contributionType = contributionType;

    const filter = { ...baseFilter };
    if (status === "active") filter.isActive = true;
    else if (status === "inactive") filter.isActive = false;

    const trimmedContinent = String(continent || "").trim();
    if (trimmedContinent) filter.continent = new RegExp(`^${escapeRegex(trimmedContinent)}$`, "i");

    const trimmedCountry = String(country || "").trim();
    if (trimmedCountry) filter.country = new RegExp(`^${escapeRegex(trimmedCountry)}$`, "i");

    const trimmedState = String(state || "").trim();
    if (trimmedState) filter.state = new RegExp(`^${escapeRegex(trimmedState)}$`, "i");

    const trimmedSearch = String(search || "").trim();
    if (trimmedSearch) {
      const searchRegex = new RegExp(escapeRegex(trimmedSearch), "i");
      filter.$or = [
        { fullName: searchRegex },
        { email: searchRegex },
        { country: searchRegex },
        { state: searchRegex },
        { contact: searchRegex },
      ];
    }

    const pageNumber = Math.max(1, parseInt(page, 10) || 1);
    const pageSize = Math.min(100, Math.max(1, parseInt(limit, 10) || 25));

    const [contributors, total, totalCount, activeCount, inactiveCount] = await Promise.all([
      Contributor.find(filter)
        .sort({ fullName: 1 })
        .skip((pageNumber - 1) * pageSize)
        .limit(pageSize)
        .lean(),
      Contributor.countDocuments(filter),
      Contributor.countDocuments(baseFilter),
      Contributor.countDocuments({ ...baseFilter, isActive: true }),
      Contributor.countDocuments({ ...baseFilter, isActive: false }),
    ]);

    return res.status(200).json({
      items: contributors,
      page: pageNumber,
      limit: pageSize,
      total,
      hasMore: pageNumber * pageSize < total,
      counts: { total: totalCount, active: activeCount, inactive: inactiveCount },
    });
  } catch (error) {
    return res.status(500).json({ message: "Failed to fetch contributors" });
  }
};

const sortDistinct = (values = []) =>
  Array.from(new Set(values.map((value) => String(value || "").trim()).filter(Boolean))).sort((a, b) =>
    a.localeCompare(b)
  );

const getContributorLocations = async (req, res) => {
  try {
    const { contributionType, continent, country } = req.query;

    const baseFilter = {};
    if (contributionType) baseFilter.contributionType = contributionType;

    const continentFilter = { ...baseFilter };
    const trimmedContinent = String(continent || "").trim();
    if (trimmedContinent) continentFilter.continent = new RegExp(`^${escapeRegex(trimmedContinent)}$`, "i");

    const countryFilter = { ...continentFilter };
    const trimmedCountry = String(country || "").trim();
    if (trimmedCountry) countryFilter.country = new RegExp(`^${escapeRegex(trimmedCountry)}$`, "i");

    const [continents, countries, states] = await Promise.all([
      Contributor.distinct("continent", baseFilter),
      Contributor.distinct("country", continentFilter),
      Contributor.distinct("state", countryFilter),
    ]);

    return res.status(200).json({
      continents: sortDistinct(continents),
      countries: sortDistinct(countries),
      states: sortDistinct(states),
    });
  } catch (error) {
    return res.status(500).json({ message: "Failed to fetch contributor locations" });
  }
};

const EDITABLE_FIELDS = [
  "fullName",
  "state",
  "country",
  "continent",
  "website",
  "linkedinProfile",
  "instagramProfile",
  "facebookProfile",
  "email",
  "contact",
];

const updateContributor = async (req, res) => {
  try {
    const { id } = req.params;
    const update = {};
    EDITABLE_FIELDS.forEach((field) => {
      if (field in req.body) update[field] = String(req.body[field] || "").trim();
    });
    if ("isActive" in req.body) update.isActive = Boolean(req.body.isActive);

    const contributor = await Contributor.findByIdAndUpdate(id, update, {
      new: true,
      runValidators: true,
    });
    if (!contributor) {
      return res.status(404).json({ message: "Contributor not found" });
    }
    return res.status(200).json(contributor);
  } catch (error) {
    return res.status(500).json({ message: "Failed to update contributor" });
  }
};

const cellStr = (row, key) => String(row[key] || "").trim();

// Single-sheet CSV, header row: Full Name, State, Country, Continent,
// Website, Linkedin Profile, Instagram Profile, Facebook Profile, Email,
// Contact (Sr. No / Contribution Type / Is Active columns are ignored, if
// present) — same shape as scripts/importContributors.js.
const parseContributorsCsv = (buffer) =>
  new Promise((resolve, reject) => {
    const rows = [];
    let rowNumber = 1; // header is row 1
    Readable.from(buffer.toString("utf-8").trim())
      .pipe(csvParser())
      .on("data", (row) => {
        rowNumber += 1;
        const fullName = cellStr(row, "Full Name");
        if (!fullName) return;
        rows.push({
          rowNumber,
          fullName,
          state: cellStr(row, "State"),
          country: cellStr(row, "Country"),
          continent: cellStr(row, "Continent"),
          website: cellStr(row, "Website"),
          linkedinProfile: cellStr(row, "Linkedin Profile"),
          instagramProfile: cellStr(row, "Instagram Profile"),
          facebookProfile: cellStr(row, "Facebook Profile"),
          email: cellStr(row, "Email"),
          contact: cellStr(row, "Contact"),
        });
      })
      .on("end", () => resolve(rows))
      .on("error", reject);
  });

// Full names collide across different real people far more often than
// emails or websites do, so prefer those as the identity key and only fall
// back to fullName when a row has neither.
const contributorMatchKey = (fields) => {
  if (fields.email) return `email:${fields.email.toLowerCase()}`;
  if (fields.website) return `website:${fields.website.toLowerCase()}`;
  return `name:${fields.fullName.toLowerCase()}`;
};

const contributorMatchFilter = (fields, contributionType) => {
  if (fields.email) return { email: new RegExp(`^${escapeRegex(fields.email)}$`, "i"), contributionType };
  if (fields.website) return { website: new RegExp(`^${escapeRegex(fields.website)}$`, "i"), contributionType };
  return { fullName: new RegExp(`^${escapeRegex(fields.fullName)}$`, "i"), contributionType };
};

const bulkUpsertContributors = async (req, res) => {
  try {
    const { contributionType } = req.body;
    const dryRun = req.query.dryRun === "true";
    if (!CONTRIBUTION_TYPES.includes(contributionType)) {
      return res.status(400).json({ message: "contributionType must be Blogger or News Writer" });
    }
    if (!req.file) {
      return res.status(400).json({ message: "Please provide a valid .csv file" });
    }

    const rows = await parseContributorsCsv(req.file.buffer);

    const existingKeys = new Set(
      (await Contributor.find({ contributionType }, "fullName email website").lean()).map(contributorMatchKey)
    );
    const newRows = rows.filter((row) => !existingKeys.has(contributorMatchKey(row)));
    const updatedRows = rows.filter((row) => existingKeys.has(contributorMatchKey(row)));

    if (dryRun) {
      return res.status(200).json({
        dryRun: true,
        message: `${newRows.length} new, ${updatedRows.length} will update.`,
        totalRows: rows.length,
        inserted: newRows.length,
        updated: updatedRows.length,
        errorCount: 0,
        errors: [],
        newNames: newRows.map((row) => ({ row: row.rowNumber, fullName: row.fullName })),
      });
    }

    const errors = [];
    let inserted = 0;
    let updated = 0;
    for (const row of rows) {
      try {
        const { rowNumber, ...fields } = row;
        await Contributor.findOneAndUpdate(
          contributorMatchFilter(fields, contributionType),
          { $set: { ...fields, contributionType } },
          { upsert: true }
        );
        if (existingKeys.has(contributorMatchKey(fields))) updated += 1;
        else inserted += 1;
      } catch (error) {
        errors.push({ row: row.rowNumber, reason: error.message || "Failed to save row" });
      }
    }

    return res.status(200).json({
      message: `${inserted} added, ${updated} updated.`,
      totalRows: rows.length,
      inserted,
      updated,
      errorCount: errors.length,
      errors,
    });
  } catch (error) {
    return res.status(500).json({ message: error.message || "Failed to process the uploaded file" });
  }
};

module.exports = { getContributors, getContributorLocations, updateContributor, bulkUpsertContributors };
