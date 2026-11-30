import { createProject, createRoom, makeRoom, parseProject, projectStats, validateProject } from "../model.js?v=20261205-1";
import { featureHost } from "../architecture.js?v=20261205-1";
import { alignItems } from "../alignment.js?v=20261205-1";
import { updatePropertyItem, removePropertyItem } from "../property-edit.js?v=20261205-1";
import { openingSchedule, roomSchedule } from "../documentation.js?v=20261205-1";

const assert = (condition, message) => { if (!condition) throw new Error(message); };
const rejects = (action, text) => {
  try { action(); } catch (error) {
    assert(error.message.includes(text), `Unexpected error: ${error.message}`);
    return;
  }
  throw new Error(`Expected error containing: ${text}`);
};

export function runMultiBuildingTests() {
  const project = createProject();
  project.property.layout = { trees: [], driveway: null, structures: [
    { type: "guestHouse", name: "Guest", x: 0, y: 0, width: 8, depth: 6, height: 3, floors: [
      { id: "guest-ground", name: "Ground", rooms: [createRoom("guest-bed", "bedroom", "Guest bed", 0, 0, 4, 4)] },
      { id: "guest-upper", name: "Upper", rooms: [createRoom("guest-bath", "bathroom", "Guest bath", 0, 0, 3, 2.5)] },
    ] },
    { type: "securityHouse", name: "Security", x: 9, y: 0, width: 3, depth: 3, height: 3 },
  ] };
  project.features = [{ id: "guest-door", type: "door", name: "Guest door", floorId: "guest-ground", roomId: "guest-bed", side: "north", offset: 0, width: .9, height: 2, sill: 0, style: "hinged", material: "timber", glazing: "none" }];
  validateProject(project);
  const restored = parseProject(JSON.stringify(project));
  assert(featureHost(restored, restored.features[0]).name === "Guest bed", "Guest opening host lost");
  assert(projectStats(restored).floors === 4, "Floor totals omit detached buildings");
  assert(roomSchedule(restored).some(row => row.floor === "Guest / Upper" && row.room === "Guest bath"), "Guest room absent from schedule");
  assert(openingSchedule(restored)[0].host === "Guest / Ground / Guest bed", "Guest opening absent from schedule");
  assert(makeRoom("bedroom", [], restored.property.layout.structures[1]).width === 3, "Initial room exceeds footprint");
  rejects(() => updatePropertyItem(restored, "building-0", { width: 3 }), "inside the building footprint");
  const moved = structuredClone(restored);
  moved.property.layout.structures[0].floors[0].rooms[0].x = 5;
  rejects(() => validateProject(moved), "inside the building footprint");
  const duplicate = structuredClone(restored);
  duplicate.property.layout.structures[0].floors[0].id = duplicate.floors[0].id;
  rejects(() => validateProject(duplicate), "unique ID");
  const room = createRoom("guest-closet", "closet", "Closet", 5, 0, 2, 2);
  restored.property.layout.structures[0].floors[0].rooms.push(room);
  const aligned = alignItems(restored, "floor", "guest-ground", ["guest-bed", "guest-closet"], "top");
  assert(aligned.property.layout.structures[0].floors[0].rooms.length === 2, "Detached alignment lost rooms");
  const removed = removePropertyItem(restored, "building-0");
  assert(!removed.features.some(feature => feature.id === "guest-door"), "Removing building left orphaned openings");
  assert(removed.property.layout.structures[0].name === "Security", "Removing building affected another building");
  return "Multi-building model tests passed";
}
