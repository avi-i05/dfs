export function validateRequestOrigin(req, res, next) {
  if (!["POST", "PUT", "PATCH", "DELETE"].includes(req.method)) return next();
  const origin = req.get("origin");
  if (!origin) return next();
  try {
    if (new URL(origin).host !== req.get("host")) return res.status(403).json({ error: "Request origin was not accepted." });
  } catch { return res.status(403).json({ error: "Request origin was not accepted." }); }
  next();
}
