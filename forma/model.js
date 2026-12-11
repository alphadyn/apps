import { validateFeatures, validateFence } from "./architecture.js?v=20261205-1";
import { railingSettings, roofSettings, validateRailing, validateRoof, exposedRoofEdge } from "./envelope.js?v=20261122-5";
import { buildingEntries } from "./buildings.js?v=20261205-1";

export const TYPES = {
  living: { name: "Living room", icon: "sofa", color: "#e5e8d5", category: "Living", width: 6, depth: 5 },
  bedroom: { name: "Bedroom", icon: "bed", color: "#e8e1d3", category: "Private", width: 4, depth: 4 },
  bathroom: { name: "Bathroom", icon: "bath", color: "#dce6df", category: "Service", width: 3, depth: 2.5 },
  kitchen: { name: "Kitchen", icon: "kitchen", color: "#e9e6d8", category: "Living", width: 4, depth: 4 },
  dining: { name: "Dining room", icon: "dining", color: "#e5e8d5", category: "Living", width: 4, depth: 4 },
  stairs: { name: "Staircase", icon: "stairs", color: "#e2e4d8", category: "Service", width: 2, depth: 4 },
  office: { name: "Home office", icon: "desk", color: "#e5dfd1", category: "Private", width: 3.5, depth: 3 },
  terrace: { name: "Terrace", icon: "sun", color: "#d9e2c9", category: "Outdoor", width: 6, depth: 3 },
  utility: { name: "Utility room", icon: "utility", color: "#dce6df", category: "Service", width: 2, depth: 2.5 },
  hallway: { name: "Hallway", icon: "hallway", color: "#e9e6db", category: "Service", width: 1.5, depth: 5 },
  closet: { name: "Closet", icon: "closet", color: "#e5dfd1", category: "Private", width: 2, depth: 2 },
  pantry: { name: "Pantry", icon: "pantry", color: "#e9e6d8", category: "Service", width: 2, depth: 2 },
  laundry: { name: "Laundry", icon: "utility", color: "#dce6df", category: "Service", width: 2.5, depth: 3 },
  garage: { name: "Garage", icon: "garage", color: "#d8dcd5", category: "Service", width: 6, depth: 6 },
  entry: { name: "Entry / foyer", icon: "door", color: "#e8e4d7", category: "Living", width: 3, depth: 2.5 },
  storage: { name: "Storage", icon: "storage", color: "#dfdfd3", category: "Service", width: 2.5, depth: 2 },
  balcony: { name: "Balcony", icon: "sun", color: "#d9e2c9", category: "Outdoor", width: 4, depth: 2 },
};

export const isOutdoor = item => TYPES[item.type].category === "Outdoor";
export const defaultProperty = () => ({ width: 26, depth: 32, houseX: 8, houseY: 7, roadName: "Oak Lane", landscaping: true, driveway: true });
export const roomOutline = item => item.outline || [[0, 0], [item.width, 0], [item.width, item.depth], [0, item.depth]];
export const roomVertices = item => roomOutline(item).map(([x, y]) => [item.x + x, item.y + y]);
export function hasRectangularOutline(item) {
  const points = roomOutline(item), near = (a, b) => Math.abs(a - b) < 1e-8;
  return near(roomArea(item), item.width * item.depth) && points.every(([x, y], index) => {
    const [nx, ny] = points[(index + 1) % points.length];
    return near(x, nx) && (near(x, 0) || near(x, item.width)) ||
      near(y, ny) && (near(y, 0) || near(y, item.depth));
  });
}
export function roomArea(item) {
  const points = roomOutline(item);
  return Math.abs(points.reduce((sum, [x, y], index) => {
    const next = points[(index + 1) % points.length];
    return sum + x * next[1] - next[0] * y;
  }, 0)) / 2;
}
export function roomCentroid(item) {
  const points = roomOutline(item);
  const area = points.reduce((sum, [x, y], index) => {
    const next = points[(index + 1) % points.length];
    return sum + x * next[1] - next[0] * y;
  }, 0);
  if (Math.abs(area) < 1e-8) return [item.width / 2, item.depth / 2];
  const centroid = points.reduce(([cx, cy], [x, y], index) => {
    const next = points[(index + 1) % points.length], cross = x * next[1] - next[0] * y;
    return [cx + (x + next[0]) * cross, cy + (y + next[1]) * cross];
  }, [0, 0]);
  return centroid.map(value => value / (3 * area));
}
const room = (id, type, name, x, y, width, depth) => ({
  id, type, name, x, y, width, depth,
  material: ["terrace", "balcony"].includes(type) ? "deck" : ["bathroom", "utility", "laundry", "entry"].includes(type) ? "tile" : type === "garage" ? "concrete" : "oak",
});
export { room as createRoom };
export function createProject() {
  return {
    version: 1,
    name: "The 2710 Modern",
    style: "Modern organic",
    ceiling: 3,
    property: { width: 30, depth: 38, houseX: 6, houseY: 8, roadName: "2710", landscaping: true, driveway: true, fence: { enabled: true, height: 1.8, style: "slatted", material: "steel" }, layout: { driveway: { x: 21, y: 18, width: 4.5 }, routes: [{ type: "path", name: "Infinity pool", x: 20, y: 21, width: 7, depth: 12 }, { type: "path", name: "Pool deck", x: 18.5, y: 20, width: 10, depth: 14 }], trees: [] } },
    roof: { finish: "membrane", parapet: true, height: .35 },
    floors: [
      { id: "ground", name: "Ground floor", rooms: [
        room("living-1", "living", "Great room", 0, 0, 6, 6),
        room("dining-1", "dining", "Dining room", 6, 0, 5, 6),
        room("kitchen-1", "kitchen", "Chef's kitchen", 11, 0, 7, 6),
        room("guest-1", "bedroom", "Guest suite", 0, 6, 5, 5),
        room("bath-1", "bathroom", "Guest ensuite", 5, 6, 2.5, 3),
        room("entry-1", "entry", "Double-height entry", 7.5, 6, 3.5, 5),
        room("stairs-1", "stairs", "Feature staircase", 11, 6, 2, 5),
        room("garage-1", "garage", "Double garage", 13, 6, 5, 5),
        room("office-1", "office", "Library", 7.5, 11, 4, 2),
        room("spa-1", "bathroom", "Glass shower suite", 5, 9, 2.5, 2),
        { ...room("terrace-1", "terrace", "Front arrival court", 0, 11, 7.5, 2), railing: true, railingStyle: "glass", railingHeight: 1.1 },
      ] },
      { id: "upper", name: "Upper floor", rooms: [
        room("bed-1", "bedroom", "Primary suite", 0, 0, 6, 5),
        room("closet-1", "closet", "Dressing room", 6, 0, 3, 3),
        room("bath-2", "bathroom", "Primary ensuite", 6, 3, 3, 2),
        room("bed-2", "bedroom", "Bedroom 02", 9, 0, 5, 5),
        room("hall-1", "hallway", "Upper gallery", 0, 5, 6, 1.5),
        room("stairs-2", "stairs", "Feature staircase", 11, 6, 2, 5),
        room("bed-3", "bedroom", "Bedroom 03", 0, 6.5, 5, 4.5),
        room("bath-3", "bathroom", "Family bathroom", 5, 6.5, 2.5, 3),
        room("living-2", "living", "Upper lounge", 13, 6, 5, 5),
        { ...room("balcony-1", "balcony", "Upper balcony", 7.5, 6, 3.5, 5), railing: true, railingStyle: "glass", railingHeight: 1.1 },
      ] },
    ],
    features: [
      { id: "modern-gate", type: "gate", name: "Vehicle entry gate", side: "south", offset: 19.5, width: 4, height: 1.8, sill: 0, style: "sliding", material: "steel", glazing: "none" },
      { id: "modern-garage", type: "door", name: "Sectional garage doors", floorId: "ground", roomId: "garage-1", side: "south", offset: .35, width: 4.3, height: 2.2, sill: 0, style: "double", material: "timber", glazing: "none" },
      { id: "modern-entry", type: "door", name: "Timber pivot entry", floorId: "ground", roomId: "entry-1", side: "south", offset: .45, width: 1.8, height: 2.8, sill: 0, style: "pivot", material: "timber", glazing: "none" },
      { id: "modern-living-window", type: "window", name: "Living garden wall", floorId: "ground", roomId: "living-1", side: "north", offset: .1, width: 5.8, height: 2.2, sill: .35, style: "fixed", material: "aluminum", glazing: "double" },
      { id: "modern-dining-window", type: "window", name: "Al fresco dining glazing", floorId: "ground", roomId: "dining-1", side: "south", offset: .12, width: 4.2, height: 2.1, sill: .3, style: "sliding", material: "aluminum", glazing: "double" },
      { id: "modern-kitchen-window", type: "window", name: "Kitchen garden window", floorId: "ground", roomId: "kitchen-1", side: "north", offset: .18, width: 4.8, height: 1.5, sill: 1, style: "fixed", material: "aluminum", glazing: "double" },
      { id: "modern-primary-window", type: "window", name: "Primary suite panorama", floorId: "upper", roomId: "bed-1", side: "north", offset: .12, width: 5.2, height: 1.8, sill: .8, style: "sliding", material: "aluminum", glazing: "double" },
      { id: "modern-bed2-window", type: "window", name: "Upper bedroom glazing", floorId: "upper", roomId: "bed-2", side: "north", offset: .15, width: 3.8, height: 1.6, sill: .9, style: "sliding", material: "aluminum", glazing: "double" },
    ],
  };
}
export function createThumbnailProject() {
  return {
    version: 1,
    name: "The 2710 Modern",
    style: "Modern organic",
    ceiling: 3,
    property: {
      width: 32, depth: 30, houseX: 5, houseY: 6, roadName: "2710",
      landscaping: true, driveway: false,
      fence: { enabled: true, height: 1.8, style: "slatted", material: "steel" },
      layout: {
        driveway: null,
        routes: [{ type: "path", name: "Entry walk", x: 13.5, y: 16, width: 2, depth: 14, paving: "slabs" }],
        trees: [{ x: 2, y: 8, radius: 1.3 }, { x: 29, y: 8, radius: 1.3 }],
      },
    },
    roof: { finish: "membrane", parapet: false, height: .35 },
    exteriorDetails: {
      canopies: [
        { x: -.6, y: 9.5, width: 7.2, depth: 1.1, elevation: 3, thickness: .18 },
        { x: 7.8, y: 9.7, width: 3.5, depth: 1.1, elevation: 3.15, thickness: .18 },
        { x: 10.8, y: 9.5, width: 11.8, depth: 1.1, elevation: 3, thickness: .18 },
        { x: -.6, y: 9.6, width: 19.2, depth: 1, elevation: 6, thickness: .18 },
        { x: 5.7, y: 9.4, width: 2.6, depth: 1.35, elevation: 6.35, thickness: .18 },
        { x: 18, y: 6, width: 4.6, depth: 4.6, elevation: 3, thickness: .18, posts: true },
      ],
      sign: { x: 1.2, y: 17, width: 3, depth: .35, height: .8, text: "2710" },
    },
    floors: [
      { id: "ground", name: "Ground floor", rooms: [
        room("living-1", "living", "Great room", 0, 0, 6, 6),
        room("dining-1", "dining", "Dining room", 6, 0, 5, 6),
        room("kitchen-1", "kitchen", "Kitchen", 11, 0, 7, 6),
        room("office-1", "office", "Front study", 0, 6, 6, 4),
        room("stairs-1", "stairs", "Glazed staircase", 6, 6, 2, 4),
        room("entry-1", "entry", "Entry foyer", 8, 6, 3, 4),
        room("sitting-1", "living", "Front sitting room", 11, 6, 7, 4),
        { ...room("terrace-1", "terrace", "Side patio", 18, 6, 4, 4), material: "tile" },
      ] },
      { id: "upper", name: "Upper floor", rooms: [
        room("bed-1", "bedroom", "Primary suite", 0, 0, 6, 5),
        room("closet-1", "closet", "Dressing room", 6, 0, 3, 3),
        room("bath-2", "bathroom", "Primary ensuite", 6, 3, 3, 2),
        room("bed-2", "bedroom", "Bedroom 02", 9, 0, 5, 5),
        room("hall-1", "hallway", "Upper hall", 0, 5, 6, 1),
        room("bed-3", "bedroom", "Front bedroom", 0, 6, 6, 4),
        room("stairs-2", "stairs", "Glazed staircase", 6, 6, 2, 4),
        room("hall-2", "hallway", "Landing", 8, 5, 3, 5),
        room("living-2", "living", "Upper lounge", 11, 5, 5, 5),
        { ...room("balcony-1", "balcony", "Upper balcony", 16, 5, 2, 5), material: "tile", railing: true, railingStyle: "glass", railingHeight: 1.1 },
      ] },
    ],
    features: [
      { id: "modern-gate", type: "gate", name: "Entry gate", side: "south", offset: 13.5, width: 2, height: 1.8, sill: 0, style: "swing", material: "steel", glazing: "none" },
      { id: "modern-entry", type: "door", name: "Front pivot door", floorId: "ground", roomId: "entry-1", side: "south", offset: .35, width: 1.2, height: 2.6, sill: 0, style: "pivot", material: "steel", glazing: "none" },
      { id: "entry-sidelight", type: "window", name: "Entry sidelight", floorId: "ground", roomId: "entry-1", side: "south", offset: 1.7, width: .9, height: 2.4, sill: .15, style: "fixed", material: "aluminum", glazing: "double" },
      { id: "study-window", type: "window", name: "Front study window", floorId: "ground", roomId: "office-1", side: "south", offset: .7, width: 2.8, height: 2.1, sill: .4, style: "fixed", material: "aluminum", glazing: "double" },
      { id: "stairs-window-ground", type: "window", name: "Stair glazing lower", floorId: "ground", roomId: "stairs-1", side: "south", offset: .25, width: 1.5, height: 2.6, sill: .15, style: "fixed", material: "aluminum", glazing: "double" },
      { id: "stairs-window-upper", type: "window", name: "Stair glazing upper", floorId: "upper", roomId: "stairs-2", side: "south", offset: .25, width: 1.5, height: 2.6, sill: .15, style: "fixed", material: "aluminum", glazing: "double" },
      { id: "sitting-window", type: "window", name: "Front sitting window", floorId: "ground", roomId: "sitting-1", side: "south", offset: 2, width: 3, height: 1.8, sill: .6, style: "fixed", material: "aluminum", glazing: "double" },
      { id: "bedroom-window", type: "window", name: "Front bedroom glazing", floorId: "upper", roomId: "bed-3", side: "south", offset: .7, width: 4.3, height: 2.1, sill: .4, style: "sliding", material: "aluminum", glazing: "double" },
      { id: "lounge-window", type: "window", name: "Upper lounge glazing", floorId: "upper", roomId: "living-2", side: "south", offset: .5, width: 3.6, height: 1.7, sill: .7, style: "fixed", material: "aluminum", glazing: "double" },
    ],
  };
}
export function floorArea(floor) {
  return floor.rooms.reduce((sum, item) => sum + roomArea(item), 0);
}
export function projectStats(project) {
  const floors = buildingEntries(project).flatMap(entry => entry.floors);
  const rooms = floors.flatMap(floor => floor.rooms);
  return { area: floors.reduce((sum, floor) => sum + floorArea(floor), 0), bedrooms: rooms.filter(r => r.type === "bedroom").length, bathrooms: rooms.filter(r => r.type === "bathroom").length, floors: floors.length, rooms: rooms.length };
}
export function bounds(rooms) {
  if (!rooms.length) return { x: 0, y: 0, width: 10, depth: 10 };
  const vertices = rooms.flatMap(roomVertices);
  const x = Math.min(...vertices.map(([px]) => px));
  const y = Math.min(...vertices.map(([, py]) => py));
  return { x, y, width: Math.max(...vertices.map(([px]) => px)) - x, depth: Math.max(...vertices.map(([, py]) => py)) - y };
}
export function unionArea(rooms) {
  if (!rooms.length) return 0;
  const edges = rooms.flatMap(room => {
    const vertices = roomVertices(room);
    return vertices.map((a, index) => [a, vertices[(index + 1) % vertices.length]]);
  }).filter(([[x1], [x2]]) => Math.abs(x2 - x1) > 1e-8);
  const xs = rooms.flatMap(roomVertices).map(([x]) => x);
  for (let i = 0; i < edges.length; i++) {
    const [[ax, ay], [bx, by]] = edges[i];
    for (const [[cx, cy], [dx, dy]] of edges.slice(i + 1)) {
      const denominator = (bx - ax) * (dy - cy) - (by - ay) * (dx - cx);
      if (Math.abs(denominator) < 1e-10) continue;
      const t = ((cx - ax) * (dy - cy) - (cy - ay) * (dx - cx)) / denominator;
      const u = ((cx - ax) * (by - ay) - (cy - ay) * (bx - ax)) / denominator;
      if (t > 1e-8 && t < 1 - 1e-8 && u > 1e-8 && u < 1 - 1e-8) xs.push(ax + t * (bx - ax));
    }
  }
  const breaks = [...new Set(xs)].sort((a, b) => a - b);
  const coveredLength = x => {
    const spans = rooms.flatMap(room => {
      const vertices = roomVertices(room), ys = [];
      for (let i = 0; i < vertices.length; i++) {
        const [x1, y1] = vertices[i], [x2, y2] = vertices[(i + 1) % vertices.length];
        if ((x1 < x && x2 > x) || (x2 < x && x1 > x)) ys.push(y1 + (y2 - y1) * (x - x1) / (x2 - x1));
      }
      ys.sort((a, b) => a - b);
      const pairs = [];
      for (let i = 1; i < ys.length; i += 2) pairs.push([ys[i - 1], ys[i]]);
      return pairs;
    }).sort((a, b) => a[0] - b[0]);
    let length = 0, end = -Infinity;
    for (const [start, stop] of spans) {
      length += Math.max(0, stop - Math.max(start, end));
      end = Math.max(end, stop);
    }
    return length;
  };
  let area = 0;
  for (let i = 1; i < breaks.length; i++) {
    const width = breaks[i] - breaks[i - 1], epsilon = Math.min(width * 1e-6, 1e-8);
    if (width > 1e-8) area += width * (coveredLength(breaks[i - 1] + epsilon) + coveredLength(breaks[i] - epsilon)) / 2;
  }
  return area;
}
export function propertyStats(project) {
  const rooms = project.floors.flatMap(f => f.rooms);
  const p = project.property;
  const structures = p.layout?.structures || [];
  const footprint = unionArea([
    ...rooms.filter(r => !isOutdoor(r)).map(r => ({ ...r, x: r.x + p.houseX, y: r.y + p.houseY })),
    ...structures,
  ]);
  const outsideRooms = rooms.filter(r => {
    const b = bounds([r]);
    return b.x + p.houseX < 0 || b.y + p.houseY < 0 || b.x + b.width + p.houseX > p.width || b.y + b.depth + p.houseY > p.depth;
  });
  const roof = roofSettings(project);
  const floorHeight = project.floors.reduce((highest, f, index) => {
    let levelHeight = Math.max(highest, ...f.rooms.map(r => index * project.ceiling + (isOutdoor(r) ? r.railing ? railingSettings(r).height : .08 : project.ceiling)));
    if (roof.parapet) {
      const coverings = project.floors.slice(index + 1).flatMap(floor => floor.rooms.map(roomVertices));
      if (exteriorRoomWalls(f.rooms.filter(r => !isOutdoor(r))).some(edge => exposedRoofEdge(edge, coverings).length)) {
        levelHeight = Math.max(levelHeight, (index + 1) * project.ceiling + roof.height);
      }
    }
    return levelHeight;
  }, 0);
  const height = Math.max(floorHeight, ...(project.exteriorDetails?.canopies || []).map(canopy => canopy.elevation), project.exteriorDetails?.sign?.height || 0);
  return { lotArea: p.width * p.depth, footprint, coverage: footprint / (p.width * p.depth) * 100, height, outsideRooms };
}
export const SITE_STRUCTURE_TYPES = {
  guestHouse: "Guest house",
  boysQuarters: "Boys' quarters",
  securityHouse: "Security house",
  detachedGarage: "Detached garage",
  other: "Other building",
};

export function validateProperty(property) {
  if (!property) throw new Error("Property settings are missing.");
  for (const key of ["width", "depth"]) {
    if (!Number.isFinite(property[key]) || property[key] < 8 || property[key] > 200) throw new Error("Lot dimensions must be between 8 and 200 meters.");
  }
  for (const key of ["houseX", "houseY"]) {
    if (!Number.isFinite(property[key]) || Math.abs(property[key]) > 200) throw new Error("House positions must be within 200 meters of the lot origin.");
  }
  if (property.houseFootprint !== undefined) {
    const footprint = property.houseFootprint;
    if (!footprint || ![footprint.x, footprint.y, footprint.width, footprint.depth].every(Number.isFinite) ||
      Math.abs(footprint.x) > 200 || Math.abs(footprint.y) > 200 ||
      footprint.width < 1 || footprint.width > 200 || footprint.depth < 1 || footprint.depth > 200) {
      throw new Error("The planning outline must have a valid origin and dimensions between 1 and 200 meters.");
    }
  }
  if (typeof property.roadName !== "string" || !property.roadName.trim() || property.roadName.length > 60) throw new Error("Street names must be between 1 and 60 characters.");
  for (const key of ["northAngle", "planRotation"]) {
    if (property[key] !== undefined && (!Number.isFinite(property[key]) || property[key] < 0 || property[key] >= 360)) throw new Error("Orientation angles must be between 0 and less than 360 degrees.");
  }
  if (property.streetVisible !== undefined && typeof property.streetVisible !== "boolean") throw new Error("Street visibility must be on or off.");
  if (property.streetWidth !== undefined && (!Number.isFinite(property.streetWidth) || property.streetWidth < .5 || property.streetWidth > 50)) throw new Error("Street width must be between 0.5 and 50 meters.");
  if (typeof property.landscaping !== "boolean" || typeof property.driveway !== "boolean") throw new Error("Property landscape and driveway settings must be on or off.");
  if (property.layout !== undefined) {
    const layout = property.layout;
    if (!layout || !Array.isArray(layout.trees) || layout.trees.length > 100) throw new Error("A site layout must contain up to 100 trees.");
    for (const tree of layout.trees) {
      if (!tree || !Number.isFinite(tree.radius) || tree.radius < .2 || tree.radius > 5 ||
        !Number.isFinite(tree.x) || !Number.isFinite(tree.y) || tree.x < tree.radius || tree.y < tree.radius ||
        tree.x + tree.radius > property.width || tree.y + tree.radius > property.depth) throw new Error("Tree canopies must fit inside the lot, with radii between 0.2 and 5 meters.");
    }
    const driveway = layout.driveway;
    if (driveway !== null && (!driveway || !Number.isFinite(driveway.width) || driveway.width < .5 || driveway.width > 20 ||
      !Number.isFinite(driveway.x) || !Number.isFinite(driveway.y) || driveway.x < 0 || driveway.x + driveway.width > property.width ||
      driveway.y < 0 || driveway.y >= property.depth)) throw new Error("The driveway must fit inside the lot and extend to the street.");
    if (layout.routes !== undefined) {
      if (!Array.isArray(layout.routes) || layout.routes.length > 100) throw new Error("A site layout must contain up to 100 roads and paths.");
      for (const route of layout.routes) {
        if (!route || !["road", "path"].includes(route.type) || typeof route.name !== "string" || !route.name.trim() || route.name.length > 60 ||
          (route.paving !== undefined && (route.type !== "path" || route.paving !== "slabs")) ||
          ![route.x, route.y, route.width, route.depth].every(Number.isFinite) ||
          Math.abs(route.x) > 200 || Math.abs(route.y) > 200 || route.width < .5 || route.depth < .5 || route.width > 200 || route.depth > 200 ||
          route.x + route.width > 200 || route.y + route.depth > 200) {
          throw new Error("Roads and paths need a name and dimensions of 0.5 to 200 meters, within 200 meters of the lot origin.");
        }
      }
    }
    if (layout.structures !== undefined) {
      if (!Array.isArray(layout.structures) || layout.structures.length > 100) throw new Error("A site layout must contain up to 100 detached buildings.");
      for (const building of layout.structures) {
        if (!building || !Object.hasOwn(SITE_STRUCTURE_TYPES, building.type) || typeof building.name !== "string" ||
          !building.name.trim() || building.name.length > 60) throw new Error("Detached buildings need a valid type and name of up to 60 characters.");
        if (![building.x, building.y, building.width, building.depth, building.height].every(Number.isFinite) ||
          building.width < 1 || building.depth < 1 || building.height < 1 || building.height > 20 ||
          building.x < 0 || building.y < 0 || building.x + building.width > property.width || building.y + building.depth > property.depth) {
          throw new Error("Detached buildings must fit inside the lot, be at least 1 meter wide and deep, and be 1 to 20 meters high.");
        }
        if (building.floors !== undefined && (!Array.isArray(building.floors) || building.floors.length < 1 || building.floors.length > 8)) throw new Error("Each building must have between 1 and 8 floors.");
      }
    }
  }
  validateFence(property.fence);
  return property;
}
export function exteriorWalls(rooms, sides = ["east", "south"]) {
  return exteriorRoomWalls(rooms).flatMap(({ a, b, room, normal }) => {
    const dx = b[0] - a[0], dy = b[1] - a[1];
    if (Math.abs(dx) < 1e-8) {
      const axis = normal[0] > 0 ? "east" : "west";
      return sides.includes(axis) ? [{ axis, at: a[0], from: Math.min(a[1], b[1]), to: Math.max(a[1], b[1]), room }] : [];
    }
    if (Math.abs(dy) < 1e-8) {
      const axis = normal[1] > 0 ? "south" : "north";
      return sides.includes(axis) ? [{ axis, at: a[1], from: Math.min(a[0], b[0]), to: Math.max(a[0], b[0]), room }] : [];
    }
    return [];
  });
}
export function exteriorRoomWalls(rooms) {
  const edges = rooms.flatMap(room => {
    const points = roomVertices(room);
    return points.map((a, index) => ({ a, b: points[(index + 1) % points.length], room, index }));
  });
  return edges.flatMap(edge => {
    const [ax, ay] = edge.a, [bx, by] = edge.b, dx = bx - ax, dy = by - ay, length = Math.hypot(dx, dy);
    if (length < 1e-8) return [];
    const covered = [];
    for (const other of edges) {
      if (other.room === edge.room) continue;
      const [cx, cy] = other.a, [ex, ey] = other.b;
      if (Math.abs(dx * (cy - ay) - dy * (cx - ax)) > 1e-7 || Math.abs(dx * (ey - ay) - dy * (ex - ax)) > 1e-7) continue;
      const first = ((cx - ax) * dx + (cy - ay) * dy) / (length * length);
      const second = ((ex - ax) * dx + (ey - ay) * dy) / (length * length);
      const from = Math.max(0, Math.min(first, second)), to = Math.min(1, Math.max(first, second));
      if (to > from + 1e-8) covered.push([from, to]);
    }
    covered.sort((a, b) => a[0] - b[0]);
    const spans = [];
    let start = 0;
    for (const [from, to] of covered) {
      if (from > start + 1e-8) spans.push([start, from]);
      start = Math.max(start, to);
    }
    if (start < 1 - 1e-8) spans.push([start, 1]);
    const points = roomOutline(edge.room);
    const signedArea = points.reduce((sum, [x, y], i) => sum + x * points[(i + 1) % points.length][1] - points[(i + 1) % points.length][0] * y, 0);
    const normal = signedArea >= 0 ? [dy / length, -dx / length] : [-dy / length, dx / length];
    return spans.map(([from, to]) => ({
      room: edge.room,
      index: edge.index,
      a: [ax + dx * from, ay + dy * from],
      b: [ax + dx * to, ay + dy * to],
      normal,
    }));
  });
}
export function validateRoom(item) {
  if (!item || !Object.hasOwn(TYPES, item.type)) throw new Error("Choose a supported room type.");
  if (typeof item.id !== "string" || !item.id || item.id.length > 100) throw new Error("Room ID is invalid.");
  if (typeof item.name !== "string" || !item.name.trim() || item.name.length > 60) throw new Error("Room names must be between 1 and 60 characters.");
  for (const key of ["width", "depth"]) {
    if (typeof item[key] !== "number" || !Number.isFinite(item[key]) || item[key] < 1 || item[key] > 30) throw new Error("Room dimensions must be between 1 and 30 meters.");
  }
  for (const key of ["x", "y"]) {
    if (typeof item[key] !== "number" || !Number.isFinite(item[key]) || Math.abs(item[key]) > 200) throw new Error("Room positions must be within 200 meters of the origin.");
  }
  if (item.outline !== undefined) {
    if (!Array.isArray(item.outline) || item.outline.length < 3 || item.outline.length > 12) throw new Error("A custom room outline needs between 3 and 12 corners.");
    const points = item.outline;
    for (const point of points) {
      if (!Array.isArray(point) || point.length !== 2 || point.some(value => typeof value !== "number" || !Number.isFinite(value)) || point[0] < 0 || point[0] > item.width || point[1] < 0 || point[1] > item.depth) throw new Error("Room corners must stay within the room bounds.");
    }
    if (points.some((point, index) => {
      const next = points[(index + 1) % points.length];
      return Math.hypot(point[0] - next[0], point[1] - next[1]) < .5;
    })) throw new Error("Room walls must be at least 0.5 meters long.");
    const twiceArea = points.reduce((sum, [x, y], index) => {
      const next = points[(index + 1) % points.length];
      return sum + x * next[1] - next[0] * y;
    }, 0);
    if (Math.abs(twiceArea) < 2) throw new Error("Room outlines must enclose at least 1 square meter.");
    const cross = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
    const onSegment = (a, b, p) => Math.abs(cross(a, b, p)) < 1e-8 && p[0] >= Math.min(a[0], b[0]) - 1e-8 && p[0] <= Math.max(a[0], b[0]) + 1e-8 && p[1] >= Math.min(a[1], b[1]) - 1e-8 && p[1] <= Math.max(a[1], b[1]) + 1e-8;
    const intersects = (a, b, c, d) => {
      const abC = cross(a, b, c), abD = cross(a, b, d), cdA = cross(c, d, a), cdB = cross(c, d, b);
      return abC * abD < -1e-8 && cdA * cdB < -1e-8 || onSegment(a, b, c) || onSegment(a, b, d) || onSegment(c, d, a) || onSegment(c, d, b);
    };
    for (let i = 0; i < points.length; i++) {
      for (let j = i + 1; j < points.length; j++) {
        if (j === i + 1 || i === 0 && j === points.length - 1) continue;
        if (intersects(points[i], points[(i + 1) % points.length], points[j], points[(j + 1) % points.length])) throw new Error("Room walls cannot cross.");
      }
    }
  }
  if (!["oak", "tile", "concrete", "deck"].includes(item.material)) throw new Error("Choose a supported floor finish.");
  validateRailing(item, isOutdoor(item));
  return item;
}
export function validateProject(project) {
  if (!project || project.version !== 1) throw new Error("This is not a supported Forma project.");
  if (typeof project.name !== "string" || !project.name.trim() || project.name.length > 80) throw new Error("Project names must be between 1 and 80 characters.");
  if (!["Contemporary", "Minimalist", "Modern organic", "Mid-century"].includes(project.style)) throw new Error("Choose a supported design style.");
  if (!Number.isFinite(project.ceiling) || project.ceiling < 2 || project.ceiling > 6) throw new Error("Ceiling height must be between 2 and 6 meters.");
  validateRoof(project);
  validateProperty(project.property);
  if (project.exteriorDetails !== undefined) {
    const details = project.exteriorDetails;
    if (!details || !Array.isArray(details.canopies) || details.canopies.length > 40) throw new Error("Exterior details must contain up to 40 canopies.");
    for (const canopy of details.canopies) {
      if (!canopy || ![canopy.x, canopy.y, canopy.width, canopy.depth, canopy.elevation, canopy.thickness].every(Number.isFinite) ||
        Math.abs(canopy.x) > 200 || Math.abs(canopy.y) > 200 || canopy.width < .1 || canopy.width > 200 ||
        canopy.depth < .1 || canopy.depth > 200 || canopy.elevation < .1 || canopy.elevation > 50 ||
        canopy.thickness < .05 || canopy.thickness > 1 || canopy.thickness > canopy.elevation ||
        (canopy.posts !== undefined && typeof canopy.posts !== "boolean")) throw new Error("Exterior canopy dimensions are invalid.");
    }
    const sign = details.sign;
    if (sign !== undefined && (!sign || ![sign.x, sign.y, sign.width, sign.depth, sign.height].every(Number.isFinite) ||
      Math.abs(sign.x) > 200 || Math.abs(sign.y) > 200 || sign.width < .3 || sign.width > 20 ||
      sign.depth < .1 || sign.depth > 5 || sign.height < .2 || sign.height > 5 ||
      typeof sign.text !== "string" || !sign.text.trim() || sign.text.length > 30)) throw new Error("Exterior sign dimensions or text are invalid.");
  }
  const ids = new Set();
  for (const entry of buildingEntries(project)) {
    if (!Array.isArray(entry.floors) || entry.floors.length > 8 || (!entry.building && entry.floors.length < 1) || (entry.building && entry.building.floors !== undefined && entry.floors.length < 1)) throw new Error("Each building must have between 1 and 8 floors.");
    for (const floor of entry.floors) {
      if (!floor || typeof floor.id !== "string" || !floor.id || floor.id.length > 100 || ids.has(floor.id)) throw new Error("Each floor must have a unique ID.");
      ids.add(floor.id);
      if (typeof floor.name !== "string" || !floor.name.trim() || floor.name.length > 40) throw new Error("Floor names must be between 1 and 40 characters.");
      if (!Array.isArray(floor.rooms) || floor.rooms.length > 80) throw new Error("A floor supports up to 80 spaces.");
      for (const item of floor.rooms) {
        validateRoom(item);
        if (ids.has(item.id)) throw new Error("Each space must have a unique ID.");
        ids.add(item.id);
        if (entry.building && roomVertices(item).some(([x, y]) => x < -1e-8 || y < -1e-8 || x > entry.building.width + 1e-8 || y > entry.building.depth + 1e-8)) throw new Error(`${entry.name}: spaces must fit inside the building footprint.`);
      }
    }
  }
  validateFeatures(project, ids);
  return project;
}
export function makeRoom(type, rooms, footprint = null, dimensions = null) {
  if (!Object.hasOwn(TYPES, type)) throw new Error("Choose a supported room type.");
  const spec = TYPES[type];
  if (rooms.length >= 80) throw new Error("This floor has reached the limit of 80 spaces.");
  const width = dimensions?.width ?? Math.min(spec.width, footprint?.width ?? spec.width);
  const depth = dimensions?.depth ?? Math.min(spec.depth, footprint?.depth ?? spec.depth);
  if (footprint && (width > footprint.width || depth > footprint.depth)) throw new Error("This space does not fit inside the building.");
  let x = 0;
  let y = 0;
  const overlaps = (a, b) => a.x < b.x + b.width && a.x + a.width > b.x && a.y < b.y + b.depth && a.y + a.depth > b.y;
  while (rooms.some(r => overlaps({ x, y, width, depth }, r))) {
    x += .5;
    if (x + width > (footprint?.width ?? 30)) { x = 0; y += .5; }
    if (footprint ? y + depth > footprint.depth + 1e-8 : y > 200) throw new Error("No free space remains. Move existing rooms before adding another.");
  }
  const count = rooms.filter(r => r.type === type).length;
  return room(crypto.randomUUID(), type, `${spec.name}${count ? ` ${String(count + 1).padStart(2, "0")}` : ""}`, x, y, width, depth);
}
export function parseProject(text) {
  if (text.length > 1_000_000) throw new Error("Project files must be smaller than 1 MB.");
  let parsed;
  try { parsed = JSON.parse(text); } catch { throw new Error("The project file is not valid JSON."); }
  if (parsed && typeof parsed === "object" && parsed.property === undefined) parsed.property = defaultProperty();
  return validateProject(parsed);
}
export async function readProjectFile(file) {
  if (!file || typeof file.name !== "string" || !file.name.toLowerCase().endsWith(".json")) throw new Error("Choose a saved Forma .forma.json or .json project. Images, PDFs, and CAD files cannot be reopened as editable projects.");
  if (!Number.isFinite(file.size) || file.size > 1_000_000) throw new Error("Project files must be smaller than 1 MB.");
  return parseProject(await file.text());
}
