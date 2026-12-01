const mongoose = require("mongoose");

const contributorSchema = new mongoose.Schema(
  {
    fullName: { type: String, required: true },
    state: { type: String },
    country: { type: String },
    continent: { type: String },
    website: { type: String },
    linkedinProfile: { type: String },
    instagramProfile: { type: String },
    facebookProfile: { type: String },
    email: { type: String },
    contact: { type: String },
    contributionType: {
      type: String,
      enum: ["Blogger", "News Writer"],
      required: true,
    },
    isActive: { type: Boolean, default: false },
  },
  { timestamps: true }
);

module.exports = mongoose.model("Contributor", contributorSchema);
