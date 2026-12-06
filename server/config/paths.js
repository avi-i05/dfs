import path from "node:path";
import { fileURLToPath } from "node:url";

export const serverRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
export const dataRoot = path.join(serverRoot, ".file-demo");
export const legacyMetadataPath = path.join(dataRoot, "metadata.json");
export const frontendBuildPath = path.join(serverRoot, "dist");
