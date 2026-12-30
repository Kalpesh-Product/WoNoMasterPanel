const crypto = require("crypto");

// Partners Panel -> Master Panel server-to-server authentication. Stripe
// credentials stay in Master Panel; the browser never receives this key.
const verifyPartnersPanelServiceKey = (req, res, next) => {
  const provided = String(req.headers["x-partnerspanel-service-key"] || "");
  const expected = String(process.env.PARTNERS_PANEL_SERVICE_API_KEY || "");
  const providedBuffer = Buffer.from(provided);
  const expectedBuffer = Buffer.from(expected);
  const matches =
    expected.length > 0 &&
    providedBuffer.length === expectedBuffer.length &&
    crypto.timingSafeEqual(providedBuffer, expectedBuffer);

  if (!matches) {
    return res.status(401).json({ message: "Unauthorized" });
  }

  next();
};

module.exports = { verifyPartnersPanelServiceKey };
