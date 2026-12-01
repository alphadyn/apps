import { FILE_DRAG_TYPE, bindFileDropTarget, validateMove } from "../file-move.js";

export function runFileMoveTests() {
  const assert = (condition, message) => {
    if (!condition) throw new Error(message);
  };
  const entries = [
    { id: "file", kind: "text", space_id: "space", parent_id: null },
    { id: "folder", kind: "folder", space_id: "space", parent_id: null },
    { id: "child", kind: "folder", space_id: "space", parent_id: "folder" },
    { id: "grandchild", kind: "folder", space_id: "space", parent_id: "child" },
    { id: "foreign", kind: "folder", space_id: "other-space", parent_id: null },
  ];
  assert(validateMove(entries, entries[0], "folder"), "A file must move into a folder");
  assert(validateMove(entries, entries[2], null), "Nested items must move to All files");
  assert(!validateMove(entries, entries[2], "folder"), "Same-folder drops must not write a revision");
  for (const [source, destination] of [
    [entries[1], "folder"], [entries[1], "grandchild"], [entries[0], "missing"],
    [entries[1], "file"], [entries[0], "foreign"],
  ]) {
    let rejected = false;
    try { validateMove(entries, source, destination); } catch { rejected = true; }
    assert(rejected, `Invalid move to ${destination} must be rejected`);
  }
  const workspace = document.createElement("div");
  const folder = document.createElement("div");
  const folderContent = document.createElement("span");
  folder.append(folderContent);
  workspace.append(folder);
  document.body.append(workspace);
  const moves = [], uploads = [];
  let enabled = true;
  bindFileDropTarget(workspace, { onMove: id => moves.push(["root", id]) });
  bindFileDropTarget(folder, {
    onMove: id => moves.push(["folder", id]),
    onUpload: files => uploads.push(files),
    enabled: () => enabled,
  });
  const dispatch = (type, transfer, target = folderContent) => {
    const event = new DragEvent(type, { bubbles: true, cancelable: true, dataTransfer: transfer });
    target.dispatchEvent(event);
    return event;
  };
  const dataTransfer = () => {
    const transfer = new DataTransfer();
    // Synthetic events do not update the browser-managed dropEffect.
    Object.defineProperty(transfer, "dropEffect", { value: "none", writable: true });
    return transfer;
  };
  try {
    const transfer = dataTransfer();
    transfer.setData(FILE_DRAG_TYPE, "file");
    const over = dispatch("dragover", transfer);
    assert(over.defaultPrevented && transfer.dropEffect === "move", "Folder must accept move without an ancestor overriding the effect");
    assert(folder.classList.contains("drag-target") && !workspace.classList.contains("drag-target"), "Only the folder should highlight");
    assert(moves.length === 0, "Hovering must not move files");
    dispatch("drop", transfer);
    assert(moves.length === 1 && moves[0][0] === "folder" && moves[0][1] === "file", "A nested drop must move exactly once into the folder");
    assert(!folder.classList.contains("drag-target"), "Drop must clear highlighting");
    dispatch("drop", transfer, workspace);
    assert(moves.length === 2 && moves[1][0] === "root", "Breadcrumb/root targets must accept moves");

    const external = dataTransfer();
    external.items.add(new File(["upload"], "upload.txt", { type: "text/plain" }));
    dispatch("dragover", external);
    assert(external.dropEffect === "copy", "External uploads must use copy");
    dispatch("drop", external);
    assert(uploads.length === 1 && uploads[0][0].name === "upload.txt", "Folder must receive the external file");
    assert(moves.length === 2, "Uploads must not also move an existing item");

    const text = dataTransfer();
    text.setData("text/plain", "not a workspace file");
    assert(!dispatch("dragover", text).defaultPrevented, "Unrelated text must not be a move");
    dispatch("drop", text);
    assert(moves.length === 2 && uploads.length === 1, "Unrelated drops must do nothing");
    enabled = false;
    const standalone = document.createElement("div");
    bindFileDropTarget(standalone, { enabled: () => enabled, onMove: () => moves.push(["disabled"]) });
    assert(!dispatch("drop", transfer, standalone).defaultPrevented && moves.length === 2, "Busy targets must not perform moves");
    return "File moves: destinations, cycles, nested drop propagation, move/copy effects, uploads, no-ops, and busy-state checks passed.";
  } finally {
    workspace.remove();
  }
}
