import mongoose from "mongoose";
import dotenv from "dotenv";
import path from "path";
import { fileURLToPath } from "url";
const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: "./.env" });
dotenv.config({ path: "./server/.env" });
await mongoose.connect(process.env.MONGODB_URI);
const { default: Produce } = await import("./src/models/Produce.js");
const { default: Listing } = await import("./src/models/Listing.js");
const { default: User } = await import("./src/models/User.js");
const pid = "6aada7f44cf70903474f922e";
const p = await Produce.findById(pid).lean();
console.log("Produce doc:", JSON.stringify({ id: p._id, cropName: p.cropName, farmerId: p.farmerId, status: p.status, availability: p.availability, additionalNotes: p.additionalNotes }, null, 2));
const l = await Listing.findOne({ produceId: pid }).lean();
console.log("Listing doc:", JSON.stringify({ id: l._id, farmerId: l.farmerId, sellerId: l.sellerId, produceId: l.produceId, status: l.status }, null, 2));
const uid = "6aada2ef492cb948d4664e95";
const u = await User.findById(uid).lean();
console.log("Chandan in Mongo users:", JSON.stringify(u ? { name: u.name, mobile: u.mobile } : null));
const totals = {
  produces: await Produce.countDocuments({}),
  producesWithFarmer: await Produce.countDocuments({ farmerId: { $ne: null } }),
  users: await User.countDocuments({}),
  listings: await Listing.countDocuments({}),
};
console.log("Totals:", JSON.stringify(totals), null, 2);
process.exit(0);