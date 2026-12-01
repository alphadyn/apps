import { bounds, validateProject, SITE_STRUCTURE_TYPES } from "./model.js?v=20261207-1";

export function propertyLayout(project) {
  if (project.property.layout) return structuredClone(project.property.layout);
  const p = project.property;
  const rooms = project.floors.flatMap(f => f.rooms).map(r => ({ ...r, x: r.x + p.houseX, y: r.y + p.houseY }));
  const b = bounds(rooms), garage = project.floors[0].rooms.find(r => r.type === "garage");
  const width = garage ? Math.min(garage.width, 5) : 3.2;
  const x = Math.max(.5, Math.min(p.width - width - .5, garage ? garage.x + p.houseX : b.x + b.width - width));
  const y = Math.max(0, Math.min(p.depth, garage ? garage.y + p.houseY + garage.depth : b.y + b.depth));
  const driveway = rooms.length && y < p.depth ? { x, y, width } : null;
  const trees = [];
  for (const [px, py, size] of [[.12, .13, 1.4], [.34, .1, 1.2], [.76, .12, 1.5], [.9, .3, 1.3], [.1, .52, 1.2], [.9, .66, 1.4], [.14, .82, 1.4], [.34, .9, 1.1]]) {
    const x = p.width * px, y = p.depth * py, radius = Math.min(size, p.width * .065, p.depth * .065);
    const occupied = rooms.some(r => x + radius > r.x - .5 && x - radius < r.x + r.width + .5 && y + radius > r.y - .5 && y - radius < r.y + r.depth + .5);
    const onDrive = p.driveway && driveway && x + radius > driveway.x && x - radius < driveway.x + driveway.width && y + radius > driveway.y;
    if (!occupied && !onDrive) trees.push({ x, y, radius });
  }
  return { trees, driveway };
}

export function propertyFeatures(project) {
  const layout = propertyLayout(project), p = project.property;
  return {
    trees: p.landscaping ? layout.trees : [],
    driveway: p.driveway && layout.driveway ? { ...layout.driveway, depth: p.depth - layout.driveway.y } : null,
  };
}

export function houseFootprint(project) {
  if (project.property.houseFootprint) return { ...project.property.houseFootprint };
  const rooms = project.floors.flatMap(floor => floor.rooms);
  const outline = bounds(rooms);
  return { ...outline, width: Math.max(1, outline.width), depth: Math.max(1, outline.depth) };
}

export function propertyItem(project, id) {
  if (id === "lot") return { name: "Property lot", width: project.property.width, depth: project.property.depth };
  if (id === "house") {
    const { width, depth } = houseFootprint(project);
    return { name: "Whole house", x: project.property.houseX, y: project.property.houseY, width, depth };
  }
  const features = propertyFeatures(project);
  if (id === "driveway" && features.driveway) return { ...features.driveway, name: "Driveway" };
  const index = /^tree-(\d+)$/.exec(id)?.[1];
  if (index !== undefined && features.trees[Number(index)]) return { ...features.trees[Number(index)], name: `Tree ${Number(index) + 1}` };
  const building = /^building-(\d+)$/.exec(id)?.[1];
  if (building !== undefined && project.property.layout?.structures?.[Number(building)]) return { ...project.property.layout.structures[Number(building)] };
  const route = /^route-(\d+)$/.exec(id)?.[1];
  if (route !== undefined && project.property.layout?.routes?.[Number(route)]) return { ...project.property.layout.routes[Number(route)] };
  throw new Error("Select an available site item in the site plan.");
}

function storedItem(project, id) {
  if (id === "house") return project.property;
  if (id === "driveway") return project.property.layout.driveway;
  const match = /^(tree|building|route)-(\d+)$/.exec(id);
  if (!match) throw new Error("Select an available site item in the site plan.");
  return project.property.layout[match[1] === "tree" ? "trees" : match[1] === "route" ? "routes" : "structures"][Number(match[2])];
}

export function movePropertyItem(project, id, dx, dy) {
  if (!Number.isFinite(dx) || !Number.isFinite(dy)) throw new Error("Site movement must be a finite distance.");
  if (id === "lot") throw new Error("The lot defines the site origin; move the house and features instead.");
  propertyItem(project, id);
  const updated = structuredClone(project);
  dx = Math.round(dx * 1e9) / 1e9;
  dy = Math.round(dy * 1e9) / 1e9;
  if (dx === 0 && dy === 0) return updated;
  // Freeze generated landscaping before moving anything so unrelated objects stay put.
  updated.property.layout = propertyLayout(project);
  const item = storedItem(updated, id);
  const keys = id === "house" ? ["houseX", "houseY"] : ["x", "y"];
  item[keys[0]] = Math.round((item[keys[0]] + dx) * 1e9) / 1e9;
  item[keys[1]] = Math.round((item[keys[1]] + dy) * 1e9) / 1e9;
  return validateProject(updated);
}

export function updatePropertyItem(project, id, values) {
  propertyItem(project, id);
  const updated = structuredClone(project);
  if (id === "lot") {
    for (const key of ["width", "depth"]) if (Object.hasOwn(values, key)) updated.property[key] = values[key];
    return validateProject(updated);
  }
  updated.property.layout = propertyLayout(project);
  const item = storedItem(updated, id);
  const outline = id === "house" ? houseFootprint(project) : null;
  if (outline && ["width", "depth"].some(key => Object.hasOwn(values, key) && (!Number.isFinite(values[key]) || Math.abs(values[key] - outline[key]) > 1e-9))) {
    updated.property.houseFootprint = { ...outline };
    for (const key of ["width", "depth"]) if (Object.hasOwn(values, key)) updated.property.houseFootprint[key] = values[key];
  }
  const allowed = id === "house" ? ["x", "y"] : id === "driveway" ? ["x", "y", "width"] :
    id.startsWith("tree-") ? ["x", "y", "radius"] : id.startsWith("route-") ? ["x", "y", "width", "depth", "name", "type"] : ["x", "y", "width", "depth", "height", "name", "type"];
  for (const key of allowed) {
    if (Object.hasOwn(values, key)) item[id === "house" ? (key === "x" ? "houseX" : "houseY") : key] = values[key];
  }
  return validateProject(updated);
}

export function resizePropertyItem(project, id, dx, dy) {
  if (!Number.isFinite(dx) || !Number.isFinite(dy)) throw new Error("Site resize distances must be finite.");
  const item = propertyItem(project, id);
  const add = (value, delta) => Math.round((value + delta) * 1e9) / 1e9;
  if (id.startsWith("tree-")) return dx === 0 ? project : updatePropertyItem(project, id, { radius: add(item.radius, dx) });
  if (dx === 0 && dy === 0 && (id === "lot" || id === "house" || id === "driveway" || id.startsWith("building-") || id.startsWith("route-"))) return project;
  if (id === "lot" || id === "house") return updatePropertyItem(project, id, { width: add(item.width, dx), depth: add(item.depth, dy) });
  if (id === "driveway") return updatePropertyItem(project, id, { width: add(item.width, dx), y: add(item.y, dy) });
  if (id.startsWith("building-") || id.startsWith("route-")) return updatePropertyItem(project, id, { width: add(item.width, dx), depth: add(item.depth, dy) });
  throw new Error("Select a site feature to resize.");
}

export function addPropertyItem(project, type) {
  const updated = structuredClone(project), p = updated.property;
  p.layout = propertyLayout(project);
  let id;
  if (type === "tree") {
    p.landscaping = true;
    const radius = 1;
    p.layout.trees.push({ x: radius, y: radius, radius });
    id = `tree-${p.layout.trees.length - 1}`;
  } else if (type === "driveway") {
    if (p.layout.driveway && p.driveway) throw new Error("The property already has a driveway.");
    p.driveway = true;
    p.layout.driveway ||= { x: 0, y: p.depth / 2, width: 3 };
    id = "driveway";
  } else if (type === "road" || type === "path") {
    p.layout.routes ||= [];
    p.layout.routes.push({ type, name: type === "road" ? "Road" : "Path", x: 0, y: 0, width: type === "road" ? 6 : 1.5, depth: 8 });
    id = `route-${p.layout.routes.length - 1}`;
  } else if (Object.hasOwn(SITE_STRUCTURE_TYPES, type)) {
    p.layout.structures ||= [];
    p.layout.structures.push({ type, name: SITE_STRUCTURE_TYPES[type], x: 0, y: 0, width: 3, depth: 3, height: 2.8 });
    id = `building-${p.layout.structures.length - 1}`;
  } else throw new Error("Choose a valid site feature.");
  return { project: validateProject(updated), id };
}

export function removePropertyItem(project, id) {
  propertyItem(project, id);
  if (id === "house") throw new Error("The main house cannot be removed from the site.");
  const updated = structuredClone(project);
  updated.property.layout = propertyLayout(project);
  if (id === "driveway") {
    updated.property.layout.driveway = null;
    updated.property.driveway = false;
  } else {
    const match = /^(tree|building|route)-(\d+)$/.exec(id);
    if (match[1] === "building") {
      const floors = updated.property.layout.structures[Number(match[2])].floors || [];
      const floorIds = new Set(floors.map(floor => floor.id));
      if (updated.features) updated.features = updated.features.filter(feature => !floorIds.has(feature.floorId));
    }
    updated.property.layout[match[1] === "tree" ? "trees" : match[1] === "route" ? "routes" : "structures"].splice(Number(match[2]), 1);
  }
  return validateProject(updated);
}
