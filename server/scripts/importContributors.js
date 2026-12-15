// One-off import of the Bloggers / News Writers outreach lists (Sheet1 of each
// workbook — columns: Sr. No, Full Name, State, Country, Continent, Website,
// Linkedin Profile, Instagram Profile, Facebook Profile, Email, Contact,
// Contribution Type, Is Active) into the Contributor collection.
//
// Idempotent — upserts by fullName + contributionType, safe to re-run.
//
// Usage: node scripts/importContributors.js "<Bloggers.xlsx path>" "<News Writers.xlsx path>"

require("dotenv").config();

const ExcelJS = require("exceljs");
const connectDb = require("../config/db");
const mongoose = require("mongoose");
const Contributor = require("../models/Contributor");

const [bloggersPath, newsWritersPath] = process.argv.slice(2);
if (!bloggersPath || !newsWritersPath) {
  throw new Error('Usage: node importContributors.js "<Bloggers.xlsx path>" "<News Writers.xlsx path>"');
}

const escapeRegex = (value = "") => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

// Full names collide across different real people far more often than
// emails or websites do, so prefer those as the identity key and only fall
// back to fullName when a row has neither.
const contributorMatchFilter = (row, contributionType) => {
  if (row.email) return { email: new RegExp(`^${escapeRegex(row.email)}$`, "i"), contributionType };
  if (row.website) return { website: new RegExp(`^${escapeRegex(row.website)}$`, "i"), contributionType };
  return { fullName: new RegExp(`^${escapeRegex(row.fullName)}$`, "i"), contributionType };
};

const cellStr = (row, col) => {
  const v = row.getCell(col).value;
  if (v && typeof v === "object" && "hyperlink" in v) {
    const link = String(v.hyperlink || v.text || "").trim();
    return link.replace(/^mailto:/i, "").replace(/^tel:/i, "");
  }
  if (v && typeof v === "object" && "text" in v) return String(v.text).trim();
  return v === null || v === undefined ? "" : String(v).trim();
};

const importSheet = async (filePath, contributionType) => {
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.readFile(filePath);
  const sheet = workbook.getWorksheet("Sheet1");
  if (!sheet) throw new Error(`No "Sheet1" found in ${filePath}`);

  let upserted = 0;
  const rows = [];
  sheet.eachRow({ includeEmpty: false }, (row, rowNumber) => {
    if (rowNumber === 1) return;
    const fullName = cellStr(row, 2);
    if (!fullName) return;
    rows.push({
      fullName,
      state: cellStr(row, 3),
      country: cellStr(row, 4),
      continent: cellStr(row, 5),
      website: cellStr(row, 6),
      linkedinProfile: cellStr(row, 7),
      instagramProfile: cellStr(row, 8),
      facebookProfile: cellStr(row, 9),
      email: cellStr(row, 10),
      contact: cellStr(row, 11),
      contributionType,
      isActive: cellStr(row, 13).toLowerCase() === "yes",
    });
  });

  for (const row of rows) {
    await Contributor.findOneAndUpdate(
      contributorMatchFilter(row, contributionType),
      { $set: row },
      { upsert: true }
    );
    upserted += 1;
  }

  return upserted;
};

const run = async () => {
  await connectDb(process.env.DB_URL);

  const bloggers = await importSheet(bloggersPath, "Blogger");
  console.log(`Upserted ${bloggers} Blogger row(s).`);

  const newsWriters = await importSheet(newsWritersPath, "News Writer");
  console.log(`Upserted ${newsWriters} News Writer row(s).`);

  await mongoose.disconnect();
  console.log("Done.");
};

run().catch((error) => {
  console.error("Import failed:", error);
  process.exit(1);
});
