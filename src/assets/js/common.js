// Felles for forsiden og stedssidene: tekster, kartlag og vindrose.
import { I18N, clockText, formatNumber, readJson, t, tn } from "./common/text.js";
import { divIcon, externalMark, frag, h, svg } from "./common/dom.js";
import { DIRECTIONS, DIRECTION_LABELS, ROSE_PATHS, directionType, roseSvg } from "./common/rose.js";
import { track } from "./common/track.js";
import { layerLabel, lazyOverlays, loadScript } from "./common/layers.js";
import { wheelNeedsCtrl } from "./common/gestures.js";
import { createMap, fitWhenVisible } from "./common/map.js";
import { addViewControls } from "./common/controls.js";
import { arrowHead, directionArcs, launchPoints, offset } from "./common/launches.js";
import { addAirspaceLayers } from "./common/airspace.js";
import { addRadarLayer } from "./common/radar.js";
import { addObstacleLayer } from "./common/obstacles.js";
import { isDark } from "./common/theme.js";
import "./common/menu.js";

window.FlyingSites = {
  t: t,
  tn: tn,
  clockText: clockText,
  lang: I18N.lang || "nb",
  meta: I18N.meta,
  track: track,
  isDark: isDark,
  externalMark: externalMark,
  opensNewTab: I18N.opensNewTab || "",
  DIRECTIONS: DIRECTIONS,
  DIRECTION_LABELS: DIRECTION_LABELS,
  ROSE_PATHS: ROSE_PATHS,
  directionType: directionType,
  roseSvg: roseSvg,
  launchPoints: launchPoints,
  directionArcs: directionArcs,
  arrowHead: arrowHead,
  offset: offset,
  createMap: createMap,
  wheelNeedsCtrl: wheelNeedsCtrl,
  addAirspaceLayers: addAirspaceLayers,
  addObstacleLayer: addObstacleLayer,
  addRadarLayer: addRadarLayer,
  layerLabel: layerLabel,
  loadScript: loadScript,
  lazyOverlays: lazyOverlays,
  fitWhenVisible: fitWhenVisible,
  addViewControls: addViewControls,
  h: h,
  svg: svg,
  frag: frag,
  divIcon: divIcon,
  formatNumber: formatNumber,
  readJson: readJson,
};
