export function buildingEntries(project) {
  return [
    { name: "Main house", floors: project.floors },
    ...(project.property.layout?.structures || []).map(building => ({
      name: building.name, floors: building.floors || [], building,
    })),
  ];
}

export function findFloor(project, id) {
  for (const entry of buildingEntries(project)) {
    const floor = entry.floors.find(item => item.id === id);
    if (floor) return { ...entry, floor };
  }
  return null;
}
