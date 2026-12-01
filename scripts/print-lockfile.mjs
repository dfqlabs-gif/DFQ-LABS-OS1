import { readFileSync } from "node:fs";
const content = readFileSync("package-lock.json", "utf8");
console.log("OS1_LOCKFILE_BASE64 " + Buffer.from(content, "utf8").toString("base64"));
