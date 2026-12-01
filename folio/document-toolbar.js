const toggleCommands = ["bold", "italic", "underline", "strikeThrough", "insertUnorderedList", "insertOrderedList"];

export function updateDocumentToolbar(editor, toolbar) {
  const selection = document.getSelection();
  const inEditor = selection?.rangeCount && editor.contains(selection.anchorNode) && editor.contains(selection.focusNode);
  for (const command of toggleCommands) {
    const button = toolbar.querySelector(`[data-command="${command}"]`);
    button.setAttribute("aria-pressed", String(Boolean(inEditor && document.queryCommandState(command))));
  }
}
