// Generates a key pair for a fixed Chrome extension ID during local development.
//
//   node tools/gen-extension-key.mjs
//
// Prints the "key" value for auto_block_size_extension/manifest.json and the resulting extension ID.
// The private key is saved to tools/extension-key.pem (gitignored). Keep it private and
// never put it inside auto_block_size_extension/. If you publish to the Chrome Web Store, prefer the key
// from the store's draft item instead (see README) so dev and store IDs match.
import { generateKeyPairSync, createHash } from "node:crypto";
import { existsSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const out = join(dirname(fileURLToPath(import.meta.url)), "extension-key.pem");
if (existsSync(out)) {
  console.error(`${out} already exists. Delete it first if you really want a new extension ID.`);
  process.exit(1);
}

const { publicKey, privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
const der = publicKey.export({ type: "spki", format: "der" });

// Extension ID = first 32 hex chars of sha256(public key DER), mapped 0-f -> a-p.
const id = createHash("sha256")
  .update(der)
  .digest("hex")
  .slice(0, 32)
  .replace(/[0-9a-f]/g, (c) => String.fromCharCode(97 + parseInt(c, 16)));

writeFileSync(out, privateKey.export({ type: "pkcs8", format: "pem" }), { mode: 0o600 });

console.log(`Add to auto_block_size_extension/manifest.json:\n\n  "key": "${der.toString("base64")}",\n`);
console.log(`Extension ID: ${id}`);
console.log(`Set NEXT_PUBLIC_EXTENSION_ID="${id}" in web/.env`);
console.log(`Private key saved to ${out} (do not commit or ship it).`);
