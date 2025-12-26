// scripts/seedUnits.js
// Fully automatic seeding: creates church, ministries, and units if missing

const path = require("path");
const dotenv = require("dotenv");
dotenv.config({ path: path.resolve(__dirname, "../.env") });
const mongoose = require("mongoose");
const connectDB = require("../src/config/db");
const Unit = require("../src/models/Unit");
const Church = require("../src/models/Church");
const Organization = require("../src/models/Organization");

const MAIN_CHURCH_SLUG = "soj-umuahia";
const MAIN_MINISTRY_NAME = "Main Church";
const YOUTH_MINISTRY_NAME = "Youth and Singles Church";

const MAIN_CHURCH_UNITS = [
  "Bankers Unit",
  "Chabod",
  "Counselling Unit",
  "Couples Fellowship",
  "Grit & Grace",
  "Home Architect",
  "Joshua Generation",
  "Jubilee Airforce",
  "Jubilee Pilot",
  "Kingdom Care Unit",
  "Meeters and Greeters",
  "Mighty Arrows",
  "Pastoral Care Unit",
  "Pillars of Grace",
  "Program Logistic Unit",
  "Project Philip",
  "Protocol",
  "Real Men",
  "Recovery Unit",
  "SOJ Academy",
  "Streams Emporium",
  "Supernatural Ante-Natal",
  "Teen’s Church",
  "Temple Keepers",
  "Training and Development",
  "Transport Unit",
  "Watchtower",
  "Admin Executive Unit",
  "Pastors Executive Unit",
  "Follow-Up Unit",
];

const YOUTH_MINISTRY_UNITS = [
  "Jubilee Fountains Music",
  "Media Sound",
  "Media Projection",
  "Media Photography and Video",
  "Social Media & Content Unit",
  "Event Compere & Stage Managers",
  "Jubilee Pilot Y&S",
  "Greeters",
  "Program Logistics & Transport Unit",
  "Evangelism & Outreach Unit",
  "Singles Temple Keepers",
  "Triumphant Drama Family",
  "Capacity & Business Development Unit",
  "Follow-Up Unit",
  "Creatives Unit",
  "Artisans Unit",
  "Welfare and CSR Unit",
  "SOJ Y&S Tech Community",
];


const UNIT_SEED_MATRIX = [
  { churchSlug: MAIN_CHURCH_SLUG, ministryName: MAIN_MINISTRY_NAME, unitNames: MAIN_CHURCH_UNITS },
  { churchSlug: MAIN_CHURCH_SLUG, ministryName: YOUTH_MINISTRY_NAME, unitNames: YOUTH_MINISTRY_UNITS },
];

async function seedUnits() {
  try {
    await connectDB();
    console.log("[seedUnits] ✅ Connected to MongoDB");

    // Ensure organization exists
    let organization = await Organization.findOne({ slug: "soj-international" });
    if (!organization) {
      console.log(`[seedUnits] Creating new organization "Streams of Joy International"`);
      organization = await Organization.create({
        name: "Streams of Joy International",
        slug: "soj-international",
      });
    }

    for (const { churchSlug, ministryName, unitNames } of UNIT_SEED_MATRIX) {
      let church = await Church.findOne({ slug: churchSlug });
      if (!church) {
        console.log(`[seedUnits] Creating new church "${churchSlug}"`);
        church = await Church.create({
          name: "Streams of Joy Umuahia",
          slug: churchSlug,
          organization: organization._id,
          ministries: [],
        });
      }

      // 🧭 Ensure ministry exists in the church
      const ministryExists = church.ministries.some(
        (m) => m?.name?.toLowerCase() === ministryName.toLowerCase()
      );

      if (!ministryExists) {
        church.ministries.push({ name: ministryName });
        await church.save();
        console.log(`[seedUnits] ➕ Added ministry "${ministryName}"`);
      } else {
        console.log(`[seedUnits] Ministry "${ministryName}" already exists`);
      }

      let created = 0;
      let updated = 0;

      for (const unitName of unitNames.map((n) => n.trim()).filter(Boolean)) {
        const existing = await Unit.findOne({
          name: { $regex: new RegExp(`^${unitName}$`, "i") },
          ministryName: { $regex: new RegExp(`^${ministryName}$`, "i") },
          church: church._id,
        });

        if (!existing) {
          await Unit.create({
            name: unitName,
            church: church._id,
            ministryName,
          });
          console.log(`✅ Created "${unitName}" under "${ministryName}"`);
          created++;
        } else if (existing.name !== unitName) {
          existing.name = unitName;
          await existing.save();
          updated++;
        }
      }

      console.log(`[seedUnits] ${church.name} :: ${ministryName} → created=${created}, updated=${updated}`);
    }

    console.log("[seedUnits] ✅ Seeding complete!");
  } catch (err) {
    console.error("[seedUnits] ❌ Error:", err);
  } finally {
    console.log("[seedUnits] 🔒 MongoDB connection Done");
  }
}

if (require.main === module) seedUnits();
module.exports = { seedUnits };
