import { existsSync, readFileSync } from "node:fs";
const paths = ["node_modules/@types/react/index.d.ts", "node_modules/@types/react/package.json", "node_modules/@types/react-dom/index.d.ts"];
const state = Object.fromEntries(paths.map((path) => [path, existsSync(path)]));
if (state["node_modules/@types/react/package.json"]) {
  const pkg = JSON.parse(readFileSync("node_modules/@types/react/package.json", "utf8"));
  state.reactTypesVersion = pkg.version;
}
console.log("OS1_REACT_TYPES_CHECK " + JSON.stringify(state));
