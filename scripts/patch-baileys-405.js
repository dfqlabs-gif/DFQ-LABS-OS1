import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";

// Baileys 6.7.24 still advertises the legacy WEB companion platform.
// WhatsApp began rejecting this payload with 405 Connection Failure.
// MACOS is an existing protobuf enum in this pinned Baileys release.
// Fail the build loudly if the expected upstream code changes.
const target = resolve(
  process.cwd(),
  "node_modules/@whiskeysockets/baileys/lib/Utils/validate-connection.js",
);
let source;
try {
  source = readFileSync(target, "utf8");
} catch {
  throw new Error("Baileys 405 patch could not find the pinned validate-connection.js file.");
}
const legacy = "proto.ClientPayload.UserAgent.Platform.WEB";
const compatible = "proto.ClientPayload.UserAgent.Platform.MACOS";
if (source.includes(compatible)) {
  console.log("Baileys 405 compatibility patch already present.");
} else {
  const matches = source.split(legacy).length - 1;
  if (matches !== 1) {
    throw new Error("Baileys 405 patch expected exactly one legacy WEB platform reference; found " + matches + ". Refusing an unsafe patch.");
  }
  writeFileSync(target, source.replace(legacy, compatible), "utf8");
  console.log("Applied Baileys 405 compatibility patch (WEB → MACOS).");
}
