import { createProject, parseProject, validateProject } from "../model.js?v=20261207-1";
import { addPropertyItem, movePropertyItem, removePropertyItem, resizePropertyItem, updatePropertyItem } from "../property-edit.js?v=20261207-1";
import { renderPropertyView } from "../property-view.js?v=20261207-1";
import { alignItems } from "../alignment.js?v=20261207-1";

const assert = (condition, message) => { if (!condition) throw new Error(message); };
const rejects = action => {
  try { action(); } catch { return; }
  throw new Error("Expected validation to reject the edit");
};

export function runSiteRouteTests() {
  let project = createProject();
  const legacy = renderPropertyView(project).markup;
  assert(legacy.includes('data-property-road="true"'), "Legacy street must remain visible");
  ({ project } = addPropertyItem(project, "road"));
  ({ project } = addPropertyItem(project, "path"));
  project = updatePropertyItem(project, "route-0", { x: -12, y: 5, width: 10, depth: 4, name: "Side road" });
  project = movePropertyItem(project, "route-1", 2, 3);
  project = resizePropertyItem(project, "route-1", 1, 2);
  project = alignItems(project, "property", project.floors[0].id, ["route-0", "route-1"], "top");
  assert(project.property.layout.routes[0].y === 3 && project.property.layout.routes[1].y === 3, "Routes should align");
  rejects(() => updatePropertyItem(project, "route-0", { width: 0 }));
  rejects(() => movePropertyItem(project, "route-0", -300, 0));
  project.property.northAngle = 90;
  project.property.planRotation = 45;
  project.property.streetVisible = false;
  project.property.streetWidth = 8;
  const restored = parseProject(JSON.stringify(project));
  assert(restored.property.layout.routes.length === 2 && restored.property.northAngle === 90 && restored.property.planRotation === 45, "Site settings must survive save and open");
  const plan = renderPropertyView(restored, { editable: true, selectedSite: "route-0" }).markup;
  assert(plan.includes('data-site-route="road"') && plan.includes('data-site-route="path"') && plan.includes('data-site-resize="route-0"'), "Plan must show editable roads and paths");
  assert(plan.includes("rotate(45)") && !plan.includes('data-property-road="true"'), "Plan rotation and street visibility must be applied");
  const view3d = renderPropertyView(restored, { view: "3d" }).markup;
  assert(view3d.includes('data-site-route="road"') && view3d.includes('data-site-route="path"'), "3D must show routes");
  rejects(() => validateProject({ ...restored, property: { ...restored.property, northAngle: 360 } }));
  project = removePropertyItem(restored, "route-0");
  assert(project.property.layout.routes.length === 1 && project.property.layout.routes[0].type === "path", "Removing a route must preserve the others");
  return "Site route tests passed";
}
