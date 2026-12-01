import { readFileSync } from "node:fs";
const files = {
  package: readFileSync("package.json", "utf8"),
  lock: readFileSync("package-lock.json", "utf8"),
};
const payload = Buffer.from(JSON.stringify(files), "utf8").toString("base64");
const chunkSize = 3000;
const total = Math.ceil(payload.length / chunkSize);
for (let i = 0; i < total; i++) {
  console.log("OS1_DEPENDENCY_CHUNK " + (i + 1) + "/" + total + " " + payload.slice(i * chunkSize, (i + 1) * chunkSize));
}
