const textExtensions = new Set([
  "txt", "md", "markdown", "csv", "tsv", "log", "json", "jsonc", "yaml", "yml", "toml", "xml",
  "html", "htm", "css", "js", "mjs", "cjs", "jsx", "ts", "tsx", "py", "rb", "go", "rs", "java",
  "c", "h", "cpp", "hpp", "cs", "php", "sql", "sh", "bash", "ps1", "bat", "cmd", "ini", "conf",
  "env", "gitignore", "dockerfile", "properties", "gradle", "kt", "swift", "r", "lua", "pl", "ex", "exs",
]);

export function previewKind(file) {
  const type = (file.type || "").toLowerCase();
  const extension = file.name.toLowerCase().split(".").pop();
  if (textExtensions.has(extension) || type.startsWith("text/") || /^(application\/(json|javascript|xml|x-yaml|yaml|toml))/.test(type)) return "text";
  if (["image/png", "image/jpeg", "image/gif", "image/webp", "image/avif", "image/bmp"].includes(type)) return "image";
  if (["video/mp4", "video/webm", "video/ogg", "video/quicktime"].includes(type)) return "video";
  if (["audio/mpeg", "audio/mp4", "audio/wav", "audio/ogg", "audio/webm", "audio/aac"].includes(type)) return "audio";
  if (type === "application/pdf" || extension === "pdf") return "pdf";
  return null;
}

export function languageLabel(file) {
  return file.name.includes(".") ? file.name.split(".").pop().toUpperCase() : "TEXT";
}
