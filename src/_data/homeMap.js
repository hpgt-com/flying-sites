// Det første kartbildet på forsiden på mobil (lib/home-map.js), eller null når kildebildet ikke passer.
import { buildHomeMap } from "../../lib/home-map.js";
import { readSites } from "../../lib/site-files.js";
import site from "./site.js";

export default ({ eleventy }) => buildHomeMap(
  readSites().filter((s) => s.data.region === site.homeRegion).map((s) => s.data.launch), eleventy.directories.output);
