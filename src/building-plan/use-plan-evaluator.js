import { useCallback, useRef } from 'react';
import { createRecordEvaluator } from 'form0-core/runtime';

/**
 * The evaluator the plan's entries work their calculations out with: made for the first entry
 * opened and kept while the schema and the options it reads stay the same. It reads the whole
 * schema, which a plan makes long: made again for each floor, it was a good part of the wait.
 * @param {object} schema the form's
 * @param {{ helpers?: object, security?: object, warningSystem?: object, onDiagnostics?: Function }} [options]
 * @returns {() => object}
 */
export function usePlanEvaluator(schema, options) {
  const { helpers, security, warningSystem, onDiagnostics } = options || {};
  const kept = useRef(null);
  return useCallback(() => {
    const from = [schema, helpers, security, warningSystem, onDiagnostics];
    if (!kept.current || from.some((part, index) => part !== kept.current.from[index]))
      kept.current = {
        from,
        evaluator: createRecordEvaluator({
          schema,
          helpers,
          security,
          warningSystem,
          onDiagnostics,
          diagnostics: { console: false },
        }),
      };
    return kept.current.evaluator;
  }, [schema, helpers, security, warningSystem, onDiagnostics]);
}
