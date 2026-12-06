import multer from "multer";

export function errorHandler(error, req, res, next) {
  if (res.headersSent) return next(error);
  console.error(error);
  const status = error.status || (error instanceof multer.MulterError ? 400 : 500);
  const message = error.status ? error.message : error instanceof multer.MulterError ? "File is too large (50 MB maximum)." : "The request could not be completed.";
  res.status(status).json({ error: message });
}
