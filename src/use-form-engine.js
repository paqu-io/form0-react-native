import { normalizeUpdates, normalizeLoadedValue, scopeFields } from './utils/value-updates.js';
import { useEngineMode } from './use-engine-mode.js';
import { createEventEngineBinding } from './utils/event-engine.js';
import { useEngineDiagnostics } from './use-engine-diagnostics.js';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { validateSchema, expandBuildingPlanSchema } from 'form0-core/runtime';
import { buildRepeatableInfo } from './utils/repeatable-manager.js';
import { ensureKeys } from './utils/ensure-keys';
import { normalizeChoiceOperationValue } from './utils/choice-operation-values.js';

const createEmptyState = () => ({
  values: {},
  visible: {},
  required: {},
  read_only: {},
  errors: {},
});

const cloneDeep = (value) => {
  if (value == null) return value;
  if (typeof structuredClone === 'function') {
    return structuredClone(value);
  }
  return JSON.parse(JSON.stringify(value));
};

function hasMissingKeys(elements) {
  if (!Array.isArray(elements)) return false;
  for (const el of elements) {
    if (!el) continue;
    if (!el.key && el.data_name) {
      return true;
    }
    if (el.type === 'Section' && hasMissingKeys(el.elements || [])) {
      return true;
    }
  }
  return false;
}

function prepareSchema(schema) {
  if (!schema) return null;
  const { schema: copy } = expandBuildingPlanSchema(cloneDeep(schema));
  if (copy?.form?.elements && hasMissingKeys(copy.form.elements)) {
    ensureKeys(copy.form.elements);
  }
  if (copy?.form) {
    validateSchema(copy.form);
  }
  return copy;
}

export function useFormEngine(
  schema,
  initialValues = {},
  overrideValues,
  options = {},
  mode = 'edit'
) {
  const [state, setState] = useState(createEmptyState);
  const [engineReadyVersion, setEngineReadyVersion] = useState(0);
  const engineRef = useRef(null);
  const modeRef = useEngineMode(engineRef, mode, () => syncState());
  const initialValuesRef = useRef(initialValues || {});
  const overrideValuesRef = useRef(overrideValues || null);
  const optionsRef = useRef(options || {});
  const initialValuesSignature = useMemo(
    () => JSON.stringify(initialValues || {}),
    [initialValues]
  );
  const overrideSignature = useMemo(
    () => (overrideValues ? JSON.stringify(overrideValues) : null),
    [overrideValues]
  );

  const preparedSchema = useMemo(() => prepareSchema(schema), [schema]);

  useEffect(() => {
    initialValuesRef.current = initialValues || {};
  }, [initialValues]);

  useEffect(() => {
    overrideValuesRef.current = overrideValues || null;
  }, [overrideValues]);

  useEffect(() => {
    optionsRef.current = options || {};
  }, [options]);

  const syncState = useCallback(() => {
    const engine = engineRef.current;
    if (!engine) {
      setState(createEmptyState());
      return;
    }
    const nextState = engine.getState();
    setState({
      values: { ...(nextState.values || {}) },
      visible: { ...(nextState.visible || {}) },
      required: { ...(nextState.required || {}) },
      read_only: { ...(nextState.read_only || {}) },
      errors: { ...(nextState.errors || {}) },
    });
  }, []);

  const diagnosticGeneration = useMemo(() => ({}), [preparedSchema, initialValuesSignature]);

  const fieldOwnership = useMemo(
    () => buildRepeatableInfo(preparedSchema?.form?.elements || []).fieldOwnership,
    [preparedSchema]
  );
  const diagnosticFieldNames = useMemo(
    () =>
      [...fieldOwnership].filter(([, info]) => info.parentPath.length === 0).map(([name]) => name),
    [fieldOwnership]
  );
  const {
    createEngine: createObservedEngine,
    startScope,
    endScope,
    acceptWorkerDiagnostics,
    forwardWarning,
    getScope,
  } = useEngineDiagnostics(options, diagnosticFieldNames, [], true, diagnosticGeneration);

  const rebuildEngine = useCallback(
    (seedValues = initialValuesRef.current) => {
      if (!preparedSchema) {
        endScope();
        engineRef.current = null;
        setState(createEmptyState());
        return;
      }
      const engine = createObservedEngine({
        mode: modeRef.current,
        schema: preparedSchema,
        initialValues: { ...(seedValues || {}) },
        helpers: optionsRef.current.helpers,
        security: optionsRef.current.security,
        recordSource: {
          repeatable: () => optionsRef.current.recordRepeatable?.() || {},
          setRepeatable: (next) => optionsRef.current.setRecordRepeatable?.(next),
          notify: () => syncState(),
        },
      });
      engine.eval();
      engineRef.current = engine;
      syncState();
      setEngineReadyVersion((version) => version + 1);
    },
    [preparedSchema, syncState, createObservedEngine, endScope]
  );

  useEffect(() => {
    rebuildEngine(initialValuesRef.current);
  }, [rebuildEngine, initialValuesSignature]);

  const updateFields = useMemo(() => scopeFields(preparedSchema), [preparedSchema]);
  const applyValueUpdates = useCallback(
    (updates, replacement = false) => {
      const engine = engineRef.current;
      if (!engine) return;
      const prepared = replacement
        ? Object.fromEntries(
            Object.entries(updates).map(([name, value]) => [
              name,
              normalizeLoadedValue(
                fieldOwnership.get(name)?.field || updateFields.get(name),
                value
              ),
            ])
          )
        : normalizeUpdates(updateFields, updates, modeRef.current);
      const stateRef = engine.getState();
      let dirty = false;
      Object.entries(prepared).forEach(([field, value]) => {
        if (stateRef.values[field] !== value) {
          stateRef.values[field] = value;
          dirty = true;
        }
      });
      if (dirty) {
        engine.eval();
        syncState();
      }
    },
    [syncState, updateFields, fieldOwnership]
  );
  const setValues = useCallback((updates) => applyValueUpdates(updates), [applyValueUpdates]);

  const defaultProcessOperations = useCallback(
    (operations = []) => {
      if (!Array.isArray(operations) || operations.length === 0) {
        return;
      }

      const pendingValueUpdates = {};

      operations.forEach((operation) => {
        if (!operation || typeof operation !== 'object') {
          return;
        }

        const { type, operation: operationName, params = {} } = operation;
        if (type === 'FIELD_OPERATION' && operationName === 'SETVALUE') {
          const { fieldDataName, valueToSet } = params || {};
          if (typeof fieldDataName !== 'string' || fieldDataName.length === 0)
            throw new TypeError('SETVALUE requires a nonempty field data_name.');
          pendingValueUpdates[fieldDataName] = normalizeChoiceOperationValue(
            fieldOwnership.get(fieldDataName)?.field,
            valueToSet
          );
          return;
        }

        if (type === 'UI_OPERATION' || type === 'FIELD_OPERATION') {
          console.warn(
            'form0-react-native: unhandled operation received. Provide engineOptions.onOperations to customize it.',
            operation
          );
        }
      });

      if (Object.keys(pendingValueUpdates).length > 0) {
        setValues(pendingValueUpdates);
      }
    },
    [setValues, fieldOwnership]
  );

  const processOperations = useCallback(
    async (operations = [], meta = {}) => {
      if (!Array.isArray(operations) || !operations.length) return;
      const engine = engineRef.current;
      const immediate = operations.filter((operation) => operation?.operation !== 'MESSAGEBOX');
      const handler = optionsRef.current.onOperations;
      if (immediate.length) {
        if (typeof handler === 'function') await handler(immediate, meta, defaultProcessOperations);
        else await defaultProcessOperations(immediate, meta);
      }
      for (const operation of operations.filter((op) => op?.operation === 'MESSAGEBOX')) {
        const present = optionsRef.current.onMessageBox;
        if (typeof present !== 'function')
          throw new Error('MESSAGEBOX requires an onMessageBox presenter.');
        const reply = await present(operation.params, meta);
        if (engine !== engineRef.current) return;
        const result = await engine.resolveUIRequest(operation.params.requestId, reply);
        if (result.issues?.length) throw new Error(result.issues[0].message);
        await processOperations(result.operations, meta);
      }
    },
    [defaultProcessOperations]
  );

  const triggerEvent = useCallback(
    (eventType, fieldKey = null, metadata = {}) => {
      if (typeof eventType !== 'string' || eventType.length === 0) {
        console.warn('form0-react-native: triggerEvent requires a non-empty eventType string.');
        return [];
      }

      if (!engineRef.current) {
        return [];
      }

      try {
        const operations = engineRef.current.trigger(eventType, fieldKey, metadata) || [];
        if (operations.length > 0) {
          processOperations(operations, { eventType, fieldKey, metadata });
        }
        return operations;
      } catch (error) {
        console.warn('form0-react-native: triggerEvent failed.', error);
        return [];
      }
    },
    [processOperations]
  );

  useEffect(() => {
    if (!overrideValuesRef.current || !engineRef.current) {
      return;
    }
    applyValueUpdates(overrideValuesRef.current, true);
  }, [overrideSignature, applyValueUpdates]);

  const setValue = useCallback(
    (field, value) => {
      if (typeof field !== 'string' || !field)
        throw new TypeError('A field data_name is required.');
      setValues({ [field]: value });
    },
    [setValues]
  );

  const reset = useCallback(
    (nextValues = initialValuesRef.current) => {
      rebuildEngine(nextValues || {});
    },
    [rebuildEngine]
  );

  const submit = useCallback(() => {
    const engine = engineRef.current;
    return engine?.getState()?.values ? cloneDeep(engine.getState().values) : {};
  }, []);

  useEffect(() => {
    const handler = optionsRef.current.onUpdate;
    if (typeof handler === 'function' && engineRef.current) {
      try {
        const result = handler({ ...state }, engineRef.current);
        if (result && typeof result.then === 'function') Promise.resolve(result).catch(() => {});
      } catch {
        /* State observers cannot interrupt editor operations. */
      }
    }
  }, [state]);

  const getEventBinding = useCallback(
    () =>
      createEventEngineBinding({
        getEngine: () => engineRef.current,
        getScope,
        endScope,
        getOptions: () => optionsRef.current,
        applyDefault: defaultProcessOperations,
        ownedNames: [...diagnosticFieldNames, preparedSchema?.form?.status_field?.data_name].filter(
          Boolean
        ),
      }),
    [getScope, endScope, defaultProcessOperations, diagnosticFieldNames, preparedSchema]
  );

  return {
    ...state,
    getEventBinding,
    setValue,
    setValues,
    reset,
    submit,
    triggerEvent,
    processOperations,
    schema: preparedSchema,
    engine: engineRef.current,
    engineReadyVersion,
  };
}
