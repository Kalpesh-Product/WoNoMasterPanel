// Allows the request through if the caller is a superadmin OR has any of the
// given module keys in their allowedModules (server/config/masterPanelModules.js).
const requireModuleAccess = (...moduleKeys) => (req, res, next) => {
  const userData = req.userData || {};
  if (userData.isSuperAdmin || moduleKeys.some((key) => (userData.allowedModules || []).includes(key))) {
    return next();
  }
  return res.status(403).json({ message: "You don't have access to this module" });
};

module.exports = requireModuleAccess;
