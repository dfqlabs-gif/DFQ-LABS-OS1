import { readFileSync } from "node:fs";
const files = {
  package: readFileSync("package.json", "utf8"),
  lock: readFileSync("package-lock.json", "utf8"),
};
console.log("OS1_DEPENDENCY_FILES_BASE64 " + Buffer.from(JSON.stringify(files), "utf8").toString("base64"));
