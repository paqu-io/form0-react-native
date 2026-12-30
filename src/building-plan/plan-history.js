import { ownsBuildingPlanHistory } from 'form0-core/runtime';

/** Undo and Redo of the entry's own edits; a refused one says why on the plan. */
export function historyOf({ editor, scopeId }, view, readOnly) {
  const step = (direction) => {
    const { issues } = editor[direction]({ scopeId });
    if (issues?.length) view?.showIssues(issues);
  };
  return {
    canUndo: !readOnly && ownsBuildingPlanHistory(editor, scopeId, 'undo'),
    canRedo: !readOnly && ownsBuildingPlanHistory(editor, scopeId, 'redo'),
    undo: () => step('undo'),
    redo: () => step('redo'),
  };
}
