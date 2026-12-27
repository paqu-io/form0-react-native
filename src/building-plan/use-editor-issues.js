import { useEffect, useState } from 'react';
import { usePlanIssues } from './use-plan-issues.js';

/**
 * The issues of an entry of the plan (`plan-editor.jsx`) and what their list does: the floor's of a
 * floor's entry, the room's of any other, as on the web.
 * @param {object} options
 * @param {object} options.plan `use-plan-view.js`'s
 * @param {object} options.context the entry's
 * @param {string | null} options.roomId
 * @param {object} options.sheet the fields' (`use-raised-sheet.js`)
 * @param {Function} options.openRow `use-way-to-row.js`'s
 * @param {(fieldName: string) => void} options.onFocusField
 */
export function useEditorIssues({ plan, context, roomId, sheet, openRow, onFocusField }) {
  const { editor, path } = context;
  const items = usePlanIssues({
    plan,
    scopePath: path.slice(0, roomId ? 2 : 1),
    readRepeatable: () => editor.getRecord().repeatable,
    revision: editor.getRevision(),
    draft: true,
  });
  const [open, setOpen] = useState(false);
  // The last one fixed closes the list: it doesn't come back by itself with the next one.
  useEffect(() => {
    if (!items.length) setOpen(false);
  }, [items.length]);

  /** A row's element, selected on the plan and in sight. */
  const showRow = (indexPath) => {
    if (sheet.raised) sheet.lower();
    plan.view.runAction('select');
    plan.view.selectRow(indexPath, { look: true });
  };
  // One about the entry's own row has no element to show: its field.
  const isOwn = ({ indexPath }) => indexPath.length <= path.length;
  const openItem = (item) => {
    const { indexPath, fieldName } = item;
    if (!isOwn(item)) openRow(indexPath, { raised: true, fieldName });
    else if (fieldName) onFocusField(fieldName);
    else sheet.raise();
  };
  return {
    count: items.length,
    show: () => setOpen(true),
    showRow,
    list: {
      items,
      visible: open && items.length > 0,
      onClose: () => setOpen(false),
      onShow: (item) => (isOwn(item) ? openItem(item) : showRow(item.indexPath)),
      onOpen: openItem,
    },
  };
}
