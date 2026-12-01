export const FILE_DRAG_TYPE = "application/x-folio-entry";

export function validateMove(entries, entry, parentId) {
  const destination = parentId === null ? null : entries.find(item => item.id === parentId);
  if (parentId !== null && (!destination || destination.kind !== "folder" || destination.space_id !== entry.space_id)) {
    throw new Error("The destination folder no longer exists in this space. Refresh and try again.");
  }
  const visited = new Set([entry.id]);
  let ancestor = destination;
  while (ancestor) {
    if (visited.has(ancestor.id)) throw new Error("A folder cannot be moved inside itself or one of its folders.");
    visited.add(ancestor.id);
    ancestor = entries.find(item => item.id === ancestor.parent_id);
  }
  return entry.parent_id !== parentId;
}

export function bindFileDropTarget(target, { onMove, onUpload, enabled = () => true, className = "drag-target" }) {
  const accepts = event => enabled() && Boolean(event.dataTransfer &&
    (event.dataTransfer.types.includes(FILE_DRAG_TYPE) || (onUpload && event.dataTransfer.types.includes("Files"))));
  for (const type of ["dragenter", "dragover"]) {
    target.addEventListener(type, event => {
      if (!accepts(event)) return;
      event.preventDefault();
      event.stopPropagation();
      event.dataTransfer.dropEffect = event.dataTransfer.types.includes(FILE_DRAG_TYPE) ? "move" : "copy";
      target.classList.add(className);
    });
  }
  target.addEventListener("dragleave", event => {
    if (event.relatedTarget instanceof Node && target.contains(event.relatedTarget)) return;
    target.classList.remove(className);
  });
  target.addEventListener("drop", event => {
    target.classList.remove(className);
    if (!accepts(event)) return;
    event.preventDefault();
    event.stopPropagation();
    const id = event.dataTransfer.getData(FILE_DRAG_TYPE);
    if (id) onMove(id);
    else if (onUpload && event.dataTransfer.files.length) onUpload([...event.dataTransfer.files]);
  });
}
