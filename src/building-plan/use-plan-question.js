import { useEffect, useRef } from 'react';

// Closing waits a moment, so a question that follows at once (an edit's next) keeps the view.
const CLOSE_MS = 220;

/**
 * A plan question open over this plan (G34): what it names is drawn and in sight above its card,
 * and the plan goes back to where it was once it is answered.
 * @param {{ view: object | null, controller: object | null }} plan
 * @param {{ focus?: object } | null} question
 * @param {number | null} covered how much of the plan's bottom its card covers, once known
 */
export function usePlanQuestion({ view, controller }, question, covered) {
  const closing = useRef(null);
  useEffect(() => {
    if (!view) return undefined;
    if (question) {
      clearTimeout(closing.current);
      closing.current = null;
      view.openQuestion();
      controller.showQuestion(question.focus);
      return undefined;
    }
    if (!view.questionView) return undefined;
    closing.current = setTimeout(() => {
      closing.current = null;
      controller.clearQuestion();
      view.closeQuestion();
    }, CLOSE_MS);
    return undefined;
  }, [view, controller, question]);
  useEffect(() => () => clearTimeout(closing.current), [view]);
  useEffect(() => {
    if (question && covered != null) view?.frameQuestion(covered);
  }, [view, question, covered]);
}
