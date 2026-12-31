import {
  BuildingPlanPresentationProvider,
  BuildingPlanFieldLabel,
  useBuildingPlanPresentation,
} from './building-plan/presentation.jsx';
import { buildingPlanIssueMessages, settleBuildingPlanQuestions } from 'form0-core/runtime';
import { createSubmissionReporter } from './utils/submission-diagnostics.js';
import { createInstancePathLabeler } from './utils/submission-presentation.js';
import {
  RecordCoordinatorProvider,
  RecordCoordinatorContext,
  consumeAppliedRecordTree,
} from './record-context.jsx';
import { engineWrittenNames, sameEntryData } from './utils/entry-data.js';
import { useSubmissionReview } from './use-submission-review.js';
import { getValidationPage, VALIDATION_PAGE_SIZE } from './utils/validation-pagination.js';
import { SubmissionReview, submissionMessages } from './submission-review.jsx';
import { useContext } from 'react';
import { useBackPress } from './use-back-press.js';
import { useEventSession, useManagedEventScope } from './use-managed-events.js';
import { mergeCustomValidation, repeatableChangeMetadata } from './utils/managed-events.js';
import { buildDiagnosticInstancePath } from './utils/engine-diagnostics.js';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useFormEngine } from './use-form-engine';
import { FieldRenderer } from './field-renderer';
import { FieldRegistryProvider } from './field-registry-context.jsx';
import { Text, TextInput } from './typography.jsx';
import {
  ScrollView,
  View,
  Pressable,
  Platform,
  Alert,
  Modal,
} from 'react-native';
import {
  buildRepeatableInfo,
  cloneDeep,
  createEmptyRepeatableInstance,
} from './utils/repeatable-manager.js';
import { useRepeatableInstanceEngine } from './use-repeatable-instance.js';
import { useSameContents } from './use-same-contents.js';
import { FormHeader } from './form-header.jsx';
import { AlertButtons } from './alert-buttons.jsx';
import { PlanQuestionSheet } from './building-plan/plan-question-sheet.jsx';
import {
  BottomSheet,
  BottomSheetHeader,
  SheetScrollView,
  bottomSheetSurface,
} from './bottom-sheet.jsx';
import { ConfirmDialog } from './confirm-dialog.jsx';
import { afterKeyboardCloses } from './keyboard-dismiss.js';
import {
  FieldHighlightProvider,
  HighlightableField,
  useFieldHighlightState,
} from './field-highlight.jsx';
import { ThemeProvider, useTheme } from './theme-context.jsx';
import { ImageResolverProvider } from './image-resolver-context.jsx';
import { MediaPickerProvider } from './media-picker-context.jsx';
import { PlanGLProvider } from './building-plan/plan-gl-context.jsx';
import { ChevronRight, List, Trash2 } from './icons.js';
import {
  addRepeatableInstanceToState,
  buildRepeatableParentValues,
  getRepeatableInstances as getRepeatableInstancesFromState,
  getRepeatableInstance as getRepeatableInstanceFromState,
  removeRepeatableInstanceFromState,
  setRepeatableInstancesInState,
  updateRepeatableInstanceInState,
} from './utils/repeatable-state.js';
import {
  buildValidationSummary,
  collectValidatableFields,
  getFirstValidationIssue,
  getRepeatableAddLabel,
} from './utils/repeatable-validation.js';
import { isFieldValueEmpty } from './helpers/is-field-value-empty.js';
import {
  buildStructuredSubmission,
  buildStructuredSubmissionAsync,
  buildSubmissionRawValues,
  buildSubmissionTimestampSnapshot,
  DEFAULT_FIELD_KEY_MODE,
} from './utils/submission.js';
import {
  buildDatasetDescriptors,
  resolveDatasetRowTitle,
  getBuildingPlanMetadata,
  createBuildingPlanEditor,
  generateUuidV7,
  isBuildingPlanInternalCollection,
  buildingPlanIssueFocus,
  buildingPlanRowTitle,
} from 'form0-core/runtime';
import { planFindings } from 'form0-core/building-plan/canvas';
import {
  NO_PLAN_REFUSALS,
  nextEntryStep,
  nextPlanRefusals,
  withPlanRefusals,
} from 'form0-core/building-plan/canvas/internals';
import {
  floorEntryProblems,
  planEntryIssues,
  planFindingTags,
} from './building-plan/form-issues.js';
import { PlanEditor } from './building-plan/plan-editor.jsx';
import { PlanFindingsProvider } from './building-plan/plan-findings-context.jsx';
import { PlanLayersProvider } from './building-plan/plan-layers.jsx';
import { PlanStill } from './building-plan/plan-still.jsx';
import { SheetList } from './building-plan/sheet-list.jsx';
import { usePlanEvaluator } from './building-plan/use-plan-evaluator.js';
import {
  NewerPlanPanel,
  findNewerPlan,
  newerPlanDialog,
  useNewerPlanAtOpen,
} from './building-plan/newer-plan.jsx';
import { ControlTextInput } from './control-input.jsx';
import { KeyboardFormScrollView, useKeyboardAwareScroll } from './keyboard-aware-scroll.jsx';
import { pickOwnedValues } from './utils/value-updates.js';

const SECTION_TYPES = new Set(['Section', 'BuildingPlanSection']);
const SECTION_LIKE_TYPES = new Set(['Section', 'RepeatableSection', 'BuildingPlanSection']);
const REPEATABLE_TYPE = 'RepeatableSection';
const KEYBOARD_DISMISS_MODE = Platform.OS === 'ios' ? 'interactive' : 'on-drag';
const DEFAULT_SCROLL_OFFSET = 24;

function buildTitleDatasetIndex(schema) {
  const descriptors = buildDatasetDescriptors(schema);
  const byRepeatableKey = new Map();
  descriptors.forEach((descriptor) => {
    if (descriptor.kind !== 'repeatable') return;
    [descriptor.repeatable_field_id, descriptor.repeatable_output_key].forEach((reference) => {
      if (reference) byRepeatableKey.set(reference, descriptor);
    });
  });
  return {
    root: descriptors.find((descriptor) => descriptor.kind === 'root') || null,
    byRepeatableKey,
  };
}

/**
 * Build section hierarchy metadata for drilldown navigation.
 * Computes drilldownPath for each section to enable navigation state management.
 * @param {Array} elements - Form schema elements
 * @param {Function} resolveRepeatableKey - Optional function to resolve repeatable keys
 * @returns {{ sectionTree: Array, sectionMetadata: Object, fieldToSectionPath: Object }}
 */
function buildSectionHierarchy(elements = [], resolveRepeatableKey, isVisible = () => true) {
  const metadata = {};
  const fieldPathMap = {};

  const traverse = (nodes, sectionPath = [], drilldownPath = []) => {
    if (!Array.isArray(nodes)) {
      return [];
    }

    const treeNodes = [];

    nodes.forEach((el) => {
      if (!el) {
        return;
      }
      if (!isVisible(el)) {
        return;
      }

      if (SECTION_LIKE_TYPES.has(el.type)) {
        const sectionId = el.data_name || el.key;
        const hasSectionId = typeof sectionId === 'string' && sectionId.length > 0;
        // RepeatableSection and BuildingPlanSection always use drilldown display
        const display =
          el.type === 'RepeatableSection' || el.type === 'BuildingPlanSection'
            ? 'drilldown'
            : el.display || 'inline';
        const nextSectionPath = hasSectionId ? [...sectionPath, sectionId] : sectionPath;
        const shouldExtendDrilldown = display === 'drilldown' && hasSectionId;
        const nextDrilldownPath = shouldExtendDrilldown
          ? [...drilldownPath, sectionId]
          : drilldownPath;

        if (hasSectionId) {
          const repeatableKey =
            el.type === 'RepeatableSection' && typeof resolveRepeatableKey === 'function'
              ? resolveRepeatableKey(el)
              : null;
          metadata[sectionId] = {
            id: sectionId,
            label: el.label || el.data_name || 'Unnamed Section',
            type: el.type,
            display,
            path: nextSectionPath,
            drilldownPath: nextDrilldownPath,
            repeatableKey,
            field: el,
          };
        }

        // For BuildingPlanSection we intentionally hide its inner repeatables from navigation
        const shouldDescend = el.type !== 'BuildingPlanSection';
        const childNodes = shouldDescend
          ? traverse(el.elements || [], nextSectionPath, nextDrilldownPath)
          : [];

        if (
          hasSectionId &&
          (el.type === 'Section' ||
            el.type === 'RepeatableSection' ||
            el.type === 'BuildingPlanSection')
        ) {
          treeNodes.push({
            id: sectionId,
            label: el.label || el.data_name || 'Unnamed Section',
            display,
            type: el.type,
            children: childNodes,
          });
        } else {
          treeNodes.push(...childNodes);
        }
      } else if (el.data_name) {
        fieldPathMap[el.data_name] = sectionPath;
      }
    });

    return treeNodes;
  };

  const sectionTree = traverse(elements);
  return {
    sectionTree,
    sectionMetadata: metadata,
    fieldToSectionPath: fieldPathMap,
  };
}

/**
 * Check if pathA is a prefix of pathB (or equal to it).
 * Used for determining if a section is on the active drilldown path.
 */
function isPathPrefix(pathA, pathB) {
  if (!Array.isArray(pathA) || pathA.length === 0) {
    return false;
  }
  if (!Array.isArray(pathB)) {
    return false;
  }
  if (pathA.length > pathB.length) {
    return false;
  }
  return pathA.every((segment, index) => segment === pathB[index]);
}

const FormScrollView = React.forwardRef(function FormScrollView(
  { children, contentContainerStyle, onScroll, onLayout, style, ...props },
  ref
) {
  return (
    <ScrollView
      ref={ref}
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode={KEYBOARD_DISMISS_MODE}
      contentInsetAdjustmentBehavior="always"
      automaticallyAdjustKeyboardInsets
      onScroll={onScroll}
      onLayout={onLayout}
      scrollEventThrottle={16}
      style={style}
      contentContainerStyle={[
        {
          padding: 16,
          paddingBottom: 32,
          flexGrow: 1,
          alignItems: 'stretch',
        },
        contentContainerStyle,
      ]}
      {...props}
    >
      {children}
    </ScrollView>
  );
});

function isActiveNormalDrilldownSection(sectionInfo) {
  return (
    sectionInfo?.type === 'Section' && sectionInfo?.display === 'drilldown' && sectionInfo?.field
  );
}

function renderActiveDrilldownSectionBody({
  sectionInfo,
  renderElements,
  renderOptions,
  registerSectionContainer,
  theme,
}) {
  if (!isActiveNormalDrilldownSection(sectionInfo)) {
    return null;
  }

  const field = sectionInfo.field;
  const sectionId = sectionInfo.id || field.data_name || field.key;
  const sectionPath = Array.isArray(sectionInfo.path) ? sectionInfo.path : [];
  const description = field.description || null;

  return (
    <View
      key={sectionId || 'active-drilldown-section'}
      ref={
        sectionId && typeof registerSectionContainer === 'function'
          ? (node) => registerSectionContainer(sectionId, node)
          : undefined
      }
      style={{
        flexGrow: 1,
        width: '100%',
        alignSelf: 'stretch',
      }}
    >
      {description ? (
        <Text
          style={{
            color: theme.color.description,
            fontSize: theme.fontSize.sm,
            marginBottom: theme.spacing.md,
          }}
        >
          {description}
        </Text>
      ) : null}
      {renderElements(field.elements || [], {
        ...renderOptions,
        parentSectionPath: sectionPath,
      })}
    </View>
  );
}


/**
 * Simple deep equality check for change detection.
 * Handles primitives, arrays, and plain objects.
 */
function deepEqual(a, b) {
  if (a === b) return true;
  if (a == null || b == null) return a === b;
  if (typeof a !== typeof b) return false;
  if (typeof a !== 'object') return a === b;

  if (Array.isArray(a) !== Array.isArray(b)) return false;

  if (Array.isArray(a)) {
    if (a.length !== b.length) return false;
    return a.every((item, index) => deepEqual(item, b[index]));
  }

  const keysA = Object.keys(a);
  const keysB = Object.keys(b);
  if (keysA.length !== keysB.length) return false;

  return keysA.every((key) => deepEqual(a[key], b[key]));
}

function hasSectionNodes(sectionTree = []) {
  return Array.isArray(sectionTree) && sectionTree.length > 0;
}

/**
 * `presentField` shows plan fields as the canvas does ("Height [m]"). `fields` gives the label
 * when an issue arrives without its field (the summary prepared by the managed events carries
 * names only, so the cards showed data names). `fieldTag` says a plan field's side after it.
 */
function buildNavigationIssues(
  summary,
  sectionMetadata = {},
  fieldToSectionPath = {},
  pathLabeler,
  resolveHiddenValue,
  presentField,
  fields = [],
  fieldTag
) {
  if (!summary?.hasErrors) {
    return [];
  }

  const issues = Array.isArray(summary.orderedIssues)
    ? summary.orderedIssues
    : [
        ...(Array.isArray(summary.requiredFieldErrors) ? summary.requiredFieldErrors : []),
        ...(Array.isArray(summary.generalErrors) ? summary.generalErrors : []),
      ];

  const fieldsByName = new Map(
    fields.filter((field) => field?.data_name).map((field) => [field.data_name, field])
  );
  return issues.map((issue, index) => {
    const fieldName = issue?.fieldName || issue?.field?.data_name || null;
    const field = issue?.field || (fieldName ? fieldsByName.get(fieldName) : null) || null;
    const sectionPath = fieldName ? fieldToSectionPath?.[fieldName] : null;
    const sectionId =
      Array.isArray(sectionPath) && sectionPath.length > 0
        ? sectionPath[sectionPath.length - 1]
        : null;
    const sectionLabel = sectionId ? sectionMetadata?.[sectionId]?.label || sectionId : null;
    const instancePath = issue?.instancePath || [];
    const label =
      (field && presentField ? presentField(field)?.label : field?.label) ||
      fieldName ||
      `Issue ${index + 1}`;
    const tag = fieldName ? fieldTag?.(fieldName, instancePath) : null;
    const message = issue?.message || issue?.errorMessage || 'Validation issue';
    const recordPathLabel = pathLabeler?.(instancePath) || '';

    return {
      id: `${fieldName || 'issue'}-${index}`,
      fieldName,
      hidden: issue?.hidden === true,
      resolve: resolveHiddenValue,
      label: tag ? `${label} · ${tag}` : label,
      message,
      messages: [message],
      instancePath,
      recordPathLabel,
      sectionId,
      sectionLabel: [recordPathLabel, sectionLabel].filter(Boolean).join(' / ') || null,
      issue,
    };
  });
}

function buildSnapshotSeedSignature(rawValues = {}, repeatable = {}) {
  return JSON.stringify({
    raw_values: rawValues || {},
    repeatable: repeatable || {},
  });
}

function snapshotSeedMatchesLiveState(rawValues = {}, repeatable = {}, snapshot) {
  if (!snapshot || typeof snapshot !== 'object') {
    return false;
  }

  return (
    deepEqual(snapshot.raw_values || {}, rawValues || {}) &&
    deepEqual(snapshot.repeatable || {}, repeatable || {})
  );
}

function isObjectLike(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function toNullableString(value) {
  return value === null || typeof value === 'string' ? value : null;
}

function getTimestampSourceValue(source, key) {
  if (!isObjectLike(source)) {
    return undefined;
  }

  if (Object.prototype.hasOwnProperty.call(source, key)) {
    return source[key];
  }

  if (key === 'created_at_client' && Object.prototype.hasOwnProperty.call(source, 'created_at')) {
    return source.created_at;
  }

  if (key === 'updated_at_client' && Object.prototype.hasOwnProperty.call(source, 'updated_at')) {
    return source.updated_at;
  }

  return undefined;
}

function deriveInitialTimestamps(initialValues, overrideValues, mode = 'edit') {
  const now = mode === 'readonly' ? null : new Date().toISOString();
  const resolveValue = (key, fallback) => {
    const overrideValue = getTimestampSourceValue(overrideValues, key);
    if (overrideValue !== undefined) {
      return toNullableString(overrideValue) ?? fallback;
    }

    const initialValue = getTimestampSourceValue(initialValues, key);
    if (initialValue !== undefined) {
      return toNullableString(initialValue) ?? fallback;
    }

    return fallback;
  };

  return {
    created_at_client: resolveValue('created_at_client', now),
    updated_at_client: resolveValue('updated_at_client', now),
    created_at_server: resolveValue('created_at_server', null),
    updated_at_server: resolveValue('updated_at_server', null),
  };
}

function areTimestampValuesEqual(a, b) {
  if (a === b) {
    return true;
  }

  if (!a || !b) {
    return false;
  }

  return (
    a.created_at_client === b.created_at_client &&
    a.updated_at_client === b.updated_at_client &&
    a.created_at_server === b.created_at_server &&
    a.updated_at_server === b.updated_at_server
  );
}

function useRecordTimestamps({ initialValues, overrideValues, values, mode = 'edit' }) {
  const [timestamps, setTimestamps] = useState(() =>
    deriveInitialTimestamps(initialValues, overrideValues, mode)
  );
  const timestampsRef = useRef(timestamps);
  const sourcesRef = useRef({ initialValues, overrideValues });
  const valuesRef = useRef(values);
  const updateTimerRef = useRef(null);

  const cancelScheduledUpdate = useCallback(() => {
    if (updateTimerRef.current) {
      clearTimeout(updateTimerRef.current);
      updateTimerRef.current = null;
    }
  }, []);

  useEffect(() => () => cancelScheduledUpdate(), [cancelScheduledUpdate]);

  useEffect(() => {
    const previousSources = sourcesRef.current;
    if (
      previousSources.initialValues === initialValues &&
      previousSources.overrideValues === overrideValues
    ) {
      return;
    }

    sourcesRef.current = { initialValues, overrideValues };
    // Other override values alone don't start the record over: it keeps the dates they don't give.
    const startsOver = previousSources.initialValues !== initialValues;
    if (startsOver) cancelScheduledUpdate();
    setTimestamps((previous) => {
      const next = deriveInitialTimestamps(
        startsOver ? initialValues : previous,
        overrideValues,
        mode
      );
      return areTimestampValuesEqual(previous, next) ? previous : next;
    });
  }, [cancelScheduledUpdate, initialValues, overrideValues]);

  useEffect(() => {
    timestampsRef.current = timestamps;
  }, [timestamps]);

  useEffect(() => {
    if (valuesRef.current === values) {
      return undefined;
    }

    valuesRef.current = values;
    cancelScheduledUpdate();
    if (mode === 'readonly') return undefined;
    updateTimerRef.current = setTimeout(() => {
      updateTimerRef.current = null;
      setTimestamps((previous) => {
        const nextUpdatedAt = new Date().toISOString();
        if (previous.updated_at_client === nextUpdatedAt) {
          return previous;
        }

        return {
          ...previous,
          updated_at_client: nextUpdatedAt,
        };
      });
    }, 500);

    return cancelScheduledUpdate;
  }, [cancelScheduledUpdate, values, mode]);

  const touchUpdatedAt = useCallback((nextTimestamp = new Date().toISOString()) => {
    setTimestamps((previous) => {
      if (previous.updated_at_client === nextTimestamp) {
        return previous;
      }

      const next = {
        ...previous,
        updated_at_client: nextTimestamp,
      };
      timestampsRef.current = next;
      return next;
    });
  }, []);

  return { timestamps, timestampsRef, touchUpdatedAt };
}

function useOperationAlertBridge(externalOnOperations) {
  const [alertQueue, setAlertQueue] = useState([]);
  const [activeAlert, setActiveAlert] = useState(null);
  const nextAlertIdRef = useRef(0);
  const pendingQuestions = useRef(new Set());
  const requestMessageBox = useCallback(
    (options, lifetime = {}) =>
      new Promise((resolve) => {
        const finish = (response) => {
          pendingQuestions.current.delete(finish);
          resolve(response);
        };
        pendingQuestions.current.add(finish);
        setAlertQueue((queue) => [
          ...queue,
          {
            ...options,
            id: options.requestId,
            isCurrent: lifetime.isCurrent,
            resolve: finish,
          },
        ]);
      }),
    []
  );
  useEffect(
    () => () => {
      for (const finish of pendingQuestions.current) finish({ cancelled: true });
    },
    []
  );

  useEffect(() => {
    if (activeAlert || alertQueue.length === 0) {
      return;
    }

    setActiveAlert(alertQueue[0]);
    setAlertQueue((previous) => previous.slice(1));
  }, [activeAlert, alertQueue]);

  useEffect(() => {
    if (activeAlert?.resolve && activeAlert.isCurrent && !activeAlert.isCurrent()) {
      activeAlert.resolve({ cancelled: true });
      setActiveAlert(null);
    }
  });

  const closeAlert = useCallback(
    (response) => {
      activeAlert?.resolve?.(response?.value ? response : { cancelled: true });
      setActiveAlert(null);
    },
    [activeAlert]
  );

  const handleOperations = useCallback(
    (operations = [], meta = {}, fallback = () => {}) => {
      if (!Array.isArray(operations) || operations.length === 0) {
        return;
      }

      if (meta.scopeId) {
        return (async () => {
          let batch = [];
          const flush = async () => {
            if (!batch.length) return;
            const selected = batch;
            batch = [];
            await (externalOnOperations
              ? externalOnOperations(selected, meta, fallback)
              : fallback(selected, meta));
          };
          for (const operation of operations) {
            if (operation?.type === 'UI_OPERATION' && operation.operation === 'ALERT') {
              await flush();
              nextAlertIdRef.current += 1;
              setAlertQueue((previous) => [
                ...previous,
                {
                  id: `operation-alert-${nextAlertIdRef.current}`,
                  title: String(operation.params?.title ?? ''),
                  message: String(operation.params?.message ?? ''),
                },
              ]);
            } else batch.push(operation);
          }
          await flush();
        })();
      }

      let passthroughOperations = [];
      const flushPassthroughOperations = () => {
        if (passthroughOperations.length === 0) {
          return;
        }

        if (typeof externalOnOperations === 'function') {
          externalOnOperations(passthroughOperations, meta, fallback);
        } else {
          fallback(passthroughOperations, meta);
        }

        passthroughOperations = [];
      };

      operations.forEach((operation) => {
        if (operation?.type === 'UI_OPERATION' && operation?.operation === 'ALERT') {
          flushPassthroughOperations();
          nextAlertIdRef.current += 1;
          setAlertQueue((previous) => [
            ...previous,
            {
              id: `operation-alert-${nextAlertIdRef.current}`,
              title: operation?.params?.title != null ? String(operation.params.title) : '',
              message: operation?.params?.message != null ? String(operation.params.message) : '',
            },
          ]);
          return;
        }

        passthroughOperations.push(operation);
      });

      flushPassthroughOperations();
    },
    [externalOnOperations]
  );

  return {
    activeAlert,
    closeAlert,
    requestMessageBox,
    handleOperations,
  };
}

function FormRendererContent({
  schema,
  initialValues = {},
  initialSnapshot,
  overrideValues: givenOverrideValues,
  submissionOptions,
  submissionDiagnostics,
  eventDiagnostics,
  initialFreshness,
  onSubmit,
  onResolveHiddenValue,
  onSave,
  onSnapshotChange,
  forceShowNavigationPanel = false,
  fieldKeyMode = DEFAULT_FIELD_KEY_MODE,
  mode: modeProp = 'edit',
  repeatableEntryMode,
  keyboardScrollOffset = DEFAULT_SCROLL_OFFSET,
  // Previous / next / done bar above the keyboard.
  keyboardToolbar = true,
  debug = false,
  onSchemaReady,
  labelPosition = 'top',
  labelWidthPercent = 30,
  renderers,
  registry,
  onRequestClose,
  showPrimaryActionsInViewMode = true,
  showHeader = true,
  primaryActionMode = 'submit',
  primaryActionLabel,
  headerAccessory,
  colorMode = 'light',
  customTheme = null,
  imageResolver = null,
  mediaPicker = null,
  buildingPlanGLView = null,
  engineOptions,
}) {
  const overrideValues = useSameContents(givenOverrideValues);
  // Automatic names of new plan rows (Room 1, Door 1) follow the renderer's language; the plan's
  // questions are worded in it, their values in the form's measurement system (G33).
  const buildingPlanPresentation = useBuildingPlanPresentation();
  const buildingPlanLocale = buildingPlanPresentation.locale;
  const buildingPlanMeasurementSystem = buildingPlanPresentation.measurementSystem;
  const [rootHighlight, highlightRootField] = useFieldHighlightState();
  const mainScroll = useKeyboardAwareScroll({
    scrollOffset: keyboardScrollOffset,
    toolbar: keyboardToolbar,
    // Declared further down; only read after mount.
    getFieldInputs: () => fieldInputRefs.current,
    getFieldContainer: (name) => fieldContainerRefs.current.get(name),
    isInputReadOnly: (name) => readOnlyInputNames.current.has(name),
  });
  const initialSnapshotRawValues = useMemo(() => {
    if (!initialSnapshot) {
      return null;
    }

    return isObjectLike(initialSnapshot.raw_values) ? initialSnapshot.raw_values : {};
  }, [initialSnapshot]);
  const initialSnapshotRepeatable = useMemo(() => {
    if (!initialSnapshot) {
      return {};
    }

    return isObjectLike(initialSnapshot.repeatable) ? initialSnapshot.repeatable : {};
  }, [initialSnapshot]);
  const initialTimestampSeedValues = useMemo(() => {
    if (!initialSnapshot) {
      return initialValues;
    }

    const timestampValues = isObjectLike(initialSnapshot.timestamps)
      ? initialSnapshot.timestamps
      : {};

    return {
      ...(initialSnapshotRawValues || {}),
      ...timestampValues,
    };
  }, [initialSnapshot, initialSnapshotRawValues, initialValues]);
  const rendererInitialValues = initialSnapshot ? initialSnapshotRawValues || {} : initialValues;
  const initialRepeatableSeed = useMemo(
    () => cloneDeep(initialSnapshotRepeatable || {}),
    [initialSnapshotRepeatable]
  );
  const [appliedRendererInitialValues, setAppliedRendererInitialValues] = useState(() =>
    cloneDeep(rendererInitialValues || {})
  );
  const [appliedInitialTimestampSeedValues, setAppliedInitialTimestampSeedValues] = useState(() =>
    cloneDeep(initialTimestampSeedValues || {})
  );
  const [appliedRepeatableSeed, setAppliedRepeatableSeed] = useState(() =>
    cloneDeep(initialRepeatableSeed || {})
  );
  const { activeAlert, closeAlert, requestMessageBox, handleOperations } = useOperationAlertBridge(
    engineOptions?.onOperations
  );
  const { session: eventSession, announce: announceEventController } = useEventSession(
    engineOptions,
    schema,
    eventDiagnostics
  );
  const eventDispatchRef = useRef(null);
  const managedSaveBusyRef = useRef(false);
  // A record holding a plan saved by a newer version of the app opens read-only, with a dialog
  // saying why, once each time it opens (step 6, 2, unit 7).
  const newerPlan = useNewerPlanAtOpen(schema, initialSnapshot);
  useEffect(() => {
    if (newerPlan) requestMessageBox(newerPlanDialog(newerPlan));
  }, [newerPlan, requestMessageBox]);
  // Interaction mode changes retain the same editor and lifecycle session.
  const normalizedInitialMode = modeProp === 'readonly' || newerPlan ? 'readonly' : 'edit';
  const [interactionMode, setInteractionMode] = useState(normalizedInitialMode);
  const effectiveEngineOptions = useMemo(
    () => ({
      ...(engineOptions || {}),
      onOperations: handleOperations,
      onMessageBox: requestMessageBox,
      recordRepeatable: () => repeatableStateRef.current,
      setRecordRepeatable: (next) => {
        repeatableStateRef.current = next;
        setRepeatableState(next);
      },
    }),
    [engineOptions, handleOperations, requestMessageBox]
  );
  const {
    values,
    visible,
    read_only,
    required,
    errors,
    setValue,
    submit,
    schema: finalSchema,
    triggerEvent,
    engineReadyVersion,
    getEventBinding,
    engine: rootRecordEngine,
  } = useFormEngine(
    schema,
    appliedRendererInitialValues,
    overrideValues,
    effectiveEngineOptions,
    interactionMode
  );
  const [submitCount, setSubmitCount] = useState(0);
  const [repeatableState, setRepeatableState] = useState(appliedRepeatableSeed);
  const [repeatableStack, setRepeatableStack] = useState([]);
  // The floor of the plan the page shows: the one shown or opened last, across its entries.
  const lastPlanFloor = useRef(null);
  const [pendingRepeatableRemoval, setPendingRepeatableRemoval] = useState(null);
  const repeatableScreenIdRef = useRef(0);
  const repeatableStateRef = useRef(appliedRepeatableSeed);
  const valuesRef = useRef(values);
  const fieldContainerRefs = useRef(new Map());
  const fieldInputRefs = useRef(new Map());
  const readOnlyInputNames = useRef(new Set());
  const sectionContainerRefs = useRef(new Map());
  const loadEventTriggeredRef = useRef(false);
  const previousInteractionModeRef = useRef(null);
  const rootChangesRef = useRef(false);
  const snapshotBaselineRef = useRef(null);
  const onSnapshotChangeRef = useRef(onSnapshotChange);
  const appliedSnapshotSeedSignatureRef = useRef(null);
  const appliedSchemaRef = useRef(schema);
  const submissionSnapshotRef = useRef(null);

  // Track changes for discard prompt
  const initialValuesRef = useRef(cloneDeep(appliedRendererInitialValues || {}));
  const initialRepeatableStateRef = useRef();
  if (initialRepeatableStateRef.current === undefined)
    initialRepeatableStateRef.current = cloneDeep(appliedRepeatableSeed);
  const [hasChanges, setHasChanges] = useState(false);
  const validationNavigateRef = useRef(null);

  // Sync interaction mode when prop changes (a record holding a newer plan stays read-only)
  useEffect(() => {
    setInteractionMode(normalizedInitialMode);
  }, [normalizedInitialMode]);

  // Detect changes by comparing current values to initial values
  useEffect(() => {
    const changed =
      !deepEqual(values, initialValuesRef.current) ||
      !deepEqual(repeatableState, initialRepeatableStateRef.current);
    setHasChanges(changed);
  }, [repeatableState, values]);

  useEffect(() => {
    repeatableStateRef.current = repeatableState;
  }, [repeatableState]);

  useEffect(() => {
    valuesRef.current = values;
  }, [values]);

  useEffect(() => {
    onSnapshotChangeRef.current = onSnapshotChange;
  }, [onSnapshotChange]);

  const markRootDirty = useCallback(() => {
    rootChangesRef.current = true;
  }, []);

  const resetRootChanges = useCallback(() => {
    rootChangesRef.current = false;
  }, []);

  const enterEditMode = useCallback(() => {
    setInteractionMode('edit');
  }, []);

  const isReadOnly = interactionMode === 'readonly';

  useEffect(() => {
    if (onSchemaReady) onSchemaReady(finalSchema);
  }, [finalSchema]);

  const elements = finalSchema?.form?.elements || [];
  const titleDatasets = useMemo(() => buildTitleDatasetIndex(finalSchema), [finalSchema]);
  const repeatableMetadata = useMemo(() => buildRepeatableInfo(elements), [elements]);
  const statusField = finalSchema?.form?.status_field || null;
  const statusFieldName = statusField?.data_name || null;
  const statusValue = statusFieldName
    ? (values?.[statusFieldName] ?? statusField?.default_value ?? null)
    : null;
  const { timestamps, timestampsRef, touchUpdatedAt } = useRecordTimestamps({
    mode: interactionMode,
    initialValues: appliedInitialTimestampSeedValues,
    overrideValues,
    values,
  });
  const validatableRootFields = useMemo(
    () =>
      collectValidatableFields(elements, {
        includeRepeatableChildren: false,
      }),
    [elements]
  );
  // For the labels in the list of issues: a Submit finds those in the rows too.
  const labelledFields = useMemo(
    () => [
      ...collectValidatableFields(elements, { includeRepeatableChildren: true }),
      ...validatableRootFields,
    ],
    [elements, validatableRootFields]
  );

  // Resolve repeatable key helper for section hierarchy
  const resolveRepeatableKey = useCallback((field) => {
    if (!field) return null;
    if (field.key && typeof field.key === 'string' && field.key.trim().length > 0) {
      return field.key;
    }
    return field.data_name || null;
  }, []);

  // Build section hierarchy for drilldown navigation
  const { sectionTree, sectionMetadata, fieldToSectionPath } = useMemo(
    () =>
      buildSectionHierarchy(elements, resolveRepeatableKey, (field) => {
        if (!field?.data_name) return field?.visible !== false;
        return Object.prototype.hasOwnProperty.call(visible || {}, field.data_name)
          ? visible[field.data_name] !== false
          : field.visible !== false;
      }),
    [elements, resolveRepeatableKey, visible]
  );

  const submissionDiagnosticsRef = useRef(submissionDiagnostics);
  submissionDiagnosticsRef.current = submissionDiagnostics;
  const submissionReporter = useMemo(
    () => createSubmissionReporter('form0-react-native', () => submissionDiagnosticsRef.current),
    []
  );
  // Drilldown navigation state
  const [activeDrilldownPath, setActiveDrilldownPath] = useState([]);

  useEffect(() => {
    if (
      activeDrilldownPath.length > 0 &&
      activeDrilldownPath.some((sectionId) => !sectionMetadata[sectionId])
    ) {
      setActiveDrilldownPath([]);
    }
  }, [activeDrilldownPath, sectionMetadata]);

  useEffect(() => {
    const nextInitialValues = cloneDeep(rendererInitialValues || {});
    const nextTimestampSeedValues = cloneDeep(initialTimestampSeedValues || {});
    const nextRepeatableState = cloneDeep(initialRepeatableSeed || {});
    const nextSeedSignature = buildSnapshotSeedSignature(nextInitialValues, nextRepeatableState);
    const schemaChanged = appliedSchemaRef.current !== schema;

    if (!schemaChanged && appliedSnapshotSeedSignatureRef.current === nextSeedSignature) {
      return;
    }

    if (
      !schemaChanged &&
      appliedSnapshotSeedSignatureRef.current !== null &&
      snapshotSeedMatchesLiveState(
        nextInitialValues,
        nextRepeatableState,
        submissionSnapshotRef.current
      )
    ) {
      appliedSnapshotSeedSignatureRef.current = nextSeedSignature;
      return;
    }

    appliedSchemaRef.current = schema;
    appliedSnapshotSeedSignatureRef.current = nextSeedSignature;
    setAppliedRendererInitialValues(nextInitialValues);
    setAppliedInitialTimestampSeedValues(nextTimestampSeedValues);
    setAppliedRepeatableSeed(nextRepeatableState);

    initialValuesRef.current = nextInitialValues;
    initialRepeatableStateRef.current = nextRepeatableState;
    repeatableStateRef.current = nextRepeatableState;

    setRepeatableState(nextRepeatableState);
    setRepeatableStack([]);
    setPendingRepeatableRemoval(null);
    setSubmitCount(0);
    setActiveDrilldownPath([]);
    fieldContainerRefs.current.clear();
    fieldInputRefs.current.clear();
    sectionContainerRefs.current.clear();
    resetRootChanges();
    snapshotBaselineRef.current = null;
  }, [
    initialRepeatableSeed,
    initialTimestampSeedValues,
    rendererInitialValues,
    resetRootChanges,
    schema,
  ]);

  useEffect(() => {
    loadEventTriggeredRef.current = false;
    previousInteractionModeRef.current = null;
  }, [engineReadyVersion]);

  useEffect(() => {
    if (eventSession.config.lifecycle || !engineReadyVersion || loadEventTriggeredRef.current) {
      return;
    }

    triggerEvent('load-record');
    loadEventTriggeredRef.current = true;
  }, [engineReadyVersion, triggerEvent]);

  useEffect(() => {
    if (!engineReadyVersion) {
      return;
    }

    if (eventSession.config.lifecycle) return;
    const previousMode = previousInteractionModeRef.current;
    const enteringEditMode = interactionMode === 'edit' && previousMode !== 'edit';
    if (enteringEditMode) {
      triggerEvent('edit-record');
    }

    previousInteractionModeRef.current = interactionMode;
  }, [engineReadyVersion, interactionMode, triggerEvent]);

  // Derived drilldown state values
  const activeDrilldownSectionId =
    activeDrilldownPath.length > 0 ? activeDrilldownPath[activeDrilldownPath.length - 1] : null;
  const activeDrilldownSectionInfo = activeDrilldownSectionId
    ? sectionMetadata[activeDrilldownSectionId]
    : null;
  const drilldownDepth = activeDrilldownPath.length;
  const isRootPage = drilldownDepth === 0;
  // A first-level RepeatableSection page is its list (Back, + Add). Every other drill-down page,
  // a BuildingPlanSection's included, is a nested page (Back, no Save): the record is submitted
  // from the root only.
  const isRepeatableFirstPage =
    drilldownDepth === 1 && activeDrilldownSectionInfo?.type === REPEATABLE_TYPE;
  const isNestedDrilldownPage = drilldownDepth > 0 && !isRepeatableFirstPage;

  // Drilldown navigation functions
  const pushDrilldownSection = useCallback(
    (sectionId) => {
      const section = sectionMetadata[sectionId];
      if (!section) return;
      setActiveDrilldownPath(section.drilldownPath);
    },
    [sectionMetadata]
  );

  const popDrilldownLevel = useCallback(() => {
    if (!activeDrilldownSectionId) {
      setActiveDrilldownPath([]);
      return;
    }
    const info = sectionMetadata[activeDrilldownSectionId];
    if (!info) {
      setActiveDrilldownPath([]);
      return;
    }
    const nextDrilldownPath = info.drilldownPath.slice(0, -1);
    setActiveDrilldownPath(nextDrilldownPath);
  }, [activeDrilldownSectionId, sectionMetadata]);

  const registerRootFieldContainer = useCallback((fieldName, node) => {
    if (!fieldName) return;
    if (node) {
      fieldContainerRefs.current.set(fieldName, node);
      return;
    }
    fieldContainerRefs.current.delete(fieldName);
  }, []);

  const registerRootFieldInput = useCallback((fieldName, node, readOnly = false) => {
    if (!fieldName) return;
    if (node) {
      fieldInputRefs.current.set(fieldName, node);
      if (readOnly) readOnlyInputNames.current.add(fieldName);
      else readOnlyInputNames.current.delete(fieldName);
      return;
    }
    fieldInputRefs.current.delete(fieldName);
    readOnlyInputNames.current.delete(fieldName);
  }, []);

  const registerRootSectionContainer = useCallback((sectionId, node) => {
    if (!sectionId) return;
    if (node) {
      sectionContainerRefs.current.set(sectionId, node);
      return;
    }
    sectionContainerRefs.current.delete(sectionId);
  }, []);

  const focusRootFieldByName = useCallback(
    (fieldName) => {
      if (!fieldName) {
        return;
      }
      const input = fieldInputRefs.current.get(fieldName) || null;
      const container = fieldContainerRefs.current.get(fieldName) || null;
      if (!input && !container) {
        return;
      }
      mainScroll.focusField({ input, container });
      // Nothing to focus: the field is pointed out instead.
      if (typeof input?.focus !== 'function') highlightRootField(fieldName);
    },
    [mainScroll, highlightRootField]
  );

  const focusRootSectionById = useCallback(
    (sectionId) => {
      if (!sectionId) {
        return;
      }
      const target = sectionContainerRefs.current.get(sectionId) || null;
      if (target) {
        mainScroll.scrollToTarget(target);
      }
    },
    [mainScroll]
  );

  const navigateToRootSection = useCallback(
    (sectionId) => {
      if (!sectionId) {
        return;
      }

      const sectionInfo = sectionMetadata?.[sectionId];
      if (!sectionInfo) {
        return;
      }

      const drilldownPath = Array.isArray(sectionInfo.drilldownPath)
        ? sectionInfo.drilldownPath
        : [];
      const opensDrilldown = drilldownPath[drilldownPath.length - 1] === sectionId;
      if (opensDrilldown) {
        setActiveDrilldownPath(drilldownPath);
        return;
      }

      if (drilldownPath.length > 0) {
        setActiveDrilldownPath(drilldownPath);
        requestAnimationFrame(() => {
          requestAnimationFrame(() => {
            focusRootSectionById(sectionId);
          });
        });
        return;
      }

      requestAnimationFrame(() => {
        focusRootSectionById(sectionId);
      });
    },
    [focusRootSectionById, sectionMetadata]
  );

  const navigateToRootValidationIssue = useCallback(
    (issue) => {
      const raw = issue?.issue || issue;
      if (raw?.hidden) return;
      if (raw?.instancePath?.length) {
        validationNavigateRef.current?.(raw);
        return;
      }
      if (!issue?.fieldName) {
        return;
      }
      const sectionPath = fieldToSectionPath[issue.fieldName];
      if (Array.isArray(sectionPath) && sectionPath.length > 0) {
        const targetSectionId = sectionPath[sectionPath.length - 1];
        const sectionInfo = sectionMetadata[targetSectionId];
        if (sectionInfo) {
          setActiveDrilldownPath(sectionInfo.drilldownPath || []);
          requestAnimationFrame(() => {
            requestAnimationFrame(() => {
              focusRootFieldByName(issue.fieldName);
            });
          });
          return;
        }
      }
      requestAnimationFrame(() => {
        focusRootFieldByName(issue.fieldName);
      });
    },
    [fieldToSectionPath, focusRootFieldByName, sectionMetadata]
  );

  const buildRootValidationSummary = useCallback(
    () =>
      buildValidationSummary(validatableRootFields, {
        getValue: (field) => {
          if (!field?.data_name) {
            return null;
          }
          if (field.data_name === statusFieldName) {
            return statusValue ?? null;
          }
          return values[field.data_name];
        },
        isVisible: (field) => !field?.data_name || visible?.[field.data_name] !== false,
        isRequired: (field) => Boolean(field?.data_name && required?.[field.data_name]),
        getError: (field) => (field?.data_name ? errors?.[field.data_name] : null),
      }),
    [errors, required, statusFieldName, statusValue, validatableRootFields, values, visible]
  );

  const rootEvents = useManagedEventScope({
    session: eventSession,
    announce: announceEventController,
    getBinding: getEventBinding,
    mode: interactionMode,
    recordKind: eventSession.config.recordKind,
    data: repeatableState,
    initialEventValues: statusFieldName ? { [statusFieldName]: statusValue } : undefined,
    validate: (state) =>
      buildValidationSummary(validatableRootFields, {
        getValue: (field) =>
          field.data_name === statusFieldName
            ? (state.values[statusFieldName] ?? statusValue)
            : state.values[field.data_name],
        isVisible: (field) => state.visible[field.data_name] !== false,
        isRequired: (field) => Boolean(state.required[field.data_name]),
        getError: (field) => state.errors[field.data_name],
      }),
    serialize: async (state, intent, validationSummary, scheduling) => {
      const now = new Date().toISOString();
      touchUpdatedAt(now);
      const timestampSnapshot = buildSubmissionTimestampSnapshot(timestampsRef.current, now);
      const rawValues = buildSubmissionRawValues({
        values: state.values,
        timestampSnapshot,
        statusFieldName,
        statusValue:
          statusFieldName && Object.prototype.hasOwnProperty.call(state.values, statusFieldName)
            ? state.values[statusFieldName]
            : statusValue,
      });
      const currentRepeatable = state.repeatable || repeatableState;
      if (intent === 'draft')
        return {
          payload: {
            raw_values: rawValues,
            repeatable: cloneDeep(currentRepeatable),
            timestamps: timestampSnapshot,
          },
          meta: { validationSummary, dirty: hasChanges },
        };
      const submission = await buildStructuredSubmissionAsync(
        {
          schema: finalSchema,
          values: rawValues,
          repeatable: currentRepeatable,
          fieldKeyMode,
          timestamps: timestampSnapshot,
        },
        scheduling
      );
      return {
        payload: submission.structuredRecord,
        meta: {
          repeatable: submission.repeatable,
          rawValues: submission.rawValues,
          validationSummary,
          timestamps: submission.timestamps,
        },
      };
    },
  });
  eventDispatchRef.current = rootEvents;

  const submissionReview = useSubmissionReview(rootEvents);
  const recordCoordinator = useContext(RecordCoordinatorContext);
  const [persistedFreshness, setPersistedFreshness] = useState(initialFreshness || null);
  useEffect(() => {
    const applied = consumeAppliedRecordTree(rootRecordEngine, repeatableState);
    if (recordCoordinator?.hasCollections() && !applied) rootRecordEngine?.eval();
  }, [repeatableState, rootRecordEngine, recordCoordinator]);
  useEffect(() => {
    setPersistedFreshness(recordCoordinator?.freshness() || null);
    return recordCoordinator?.subscribe((event) => {
      if (event?.type === 'selection') markRootDirty();
      if (event?.type === 'acknowledged') {
        resetRootChanges();
        initialValuesRef.current = cloneDeep(recordCoordinator.capture().values);
        initialRepeatableStateRef.current = cloneDeep(recordCoordinator.capture().repeatable);
        setHasChanges(false);
        if (submissionSnapshotRef.current) {
          snapshotBaselineRef.current = cloneDeep(submissionSnapshotRef.current);
          onSnapshotChangeRef.current?.(cloneDeep(submissionSnapshotRef.current), {
            kind: 'seed',
            dirty: false,
          });
        }
      }
      setPersistedFreshness(recordCoordinator.freshness());
    });
  }, [recordCoordinator, markRootDirty, resetRootChanges]);
  const rootValidationSummary = useMemo(
    () =>
      rootEvents.summary ||
      mergeCustomValidation(buildRootValidationSummary(), rootEvents.findings),
    [buildRootValidationSummary, rootEvents.findings, rootEvents.summary]
  );
  const showRootValidationList = submitCount > 0 && rootValidationSummary?.hasErrors;
  const rootNavigationIssues = useMemo(
    () =>
      buildNavigationIssues(
        rootValidationSummary,
        sectionMetadata,
        fieldToSectionPath,
        createInstancePathLabeler(finalSchema, recordCoordinator?.capture(), {
          rowTitle: (repeatableKey, row) =>
            buildingPlanRowTitle({
              metadata: getBuildingPlanMetadata(finalSchema),
              repeatableKey,
              row,
            }),
        }),
        interactionMode === 'edit' && typeof onResolveHiddenValue === 'function'
          ? (finding) => recordCoordinator.resolveHiddenValue(finding, onResolveHiddenValue)
          : undefined,
        buildingPlanPresentation.field,
        labelledFields,
        showRootValidationList
          ? planFindingTags({
              metadata: getBuildingPlanMetadata(finalSchema),
              record: recordCoordinator?.capture(),
              presentation: buildingPlanPresentation,
            })
          : undefined
      ),
    [
      fieldToSectionPath,
      rootValidationSummary,
      sectionMetadata,
      interactionMode,
      onResolveHiddenValue,
      recordCoordinator,
      finalSchema,
      buildingPlanPresentation,
      labelledFields,
      showRootValidationList,
    ]
  );
  // The plans list and mark those on their rows, once a Save was tried.
  const findingsOnPlans = useMemo(
    () =>
      showRootValidationList && rootNavigationIssues.length
        ? planFindings({
            metadata: getBuildingPlanMetadata(finalSchema),
            record: recordCoordinator.capture(),
            issues: rootNavigationIssues,
          })
        : [],
    [showRootValidationList, rootNavigationIssues, finalSchema, recordCoordinator]
  );
  // Always available from the title (review of 2026-11-17), as the panel is on web. Before, it
  // needed sections, forceShowNavigationPanel or a failed submit.
  const rootNavigationPanelAvailable = true;

  const handleRootFieldValueChange = useCallback(
    (fieldDef, nextValue, applyValue = setValue) => {
      if (!fieldDef?.data_name) return;
      const dataName = fieldDef.data_name;
      markRootDirty();
      const update = () => {
        applyValue(dataName, nextValue);
        if (eventSession.config.lifecycle && fieldDef.type === 'StatusField')
          setValue(dataName, nextValue);
      };
      if (eventSession.config.lifecycle)
        eventDispatchRef.current.change(
          fieldDef.type === 'StatusField' ? 'change-status' : 'change',
          dataName,
          { value: nextValue, field: fieldDef },
          update
        );
      else {
        update();
        triggerEvent('change', dataName, { value: nextValue, field: fieldDef });
      }
    },
    [markRootDirty, setValue, triggerEvent, eventSession]
  );

  const getRepeatableInstances = useCallback((repeatableKey, parentPath = []) => {
    return getRepeatableInstancesFromState(repeatableStateRef.current, repeatableKey, parentPath);
  }, []);

  const getRepeatableInstance = useCallback((repeatableKey, instanceId, parentPath = []) => {
    return getRepeatableInstanceFromState(
      repeatableStateRef.current,
      repeatableKey,
      instanceId,
      parentPath
    );
  }, []);

  const updateRepeatableState = useCallback((updater) => {
    setRepeatableState((prev) => {
      const base = prev && typeof prev === 'object' ? prev : {};
      const next = typeof updater === 'function' ? updater(base) : base;
      repeatableStateRef.current = next;
      return next;
    });
  }, []);

  const setRepeatableInstances = useCallback(
    (repeatableKey, instances = [], parentPath = []) => {
      updateRepeatableState((prev) =>
        setRepeatableInstancesInState(prev, repeatableKey, instances, parentPath)
      );
    },
    [updateRepeatableState]
  );

  const addRepeatableInstance = useCallback(
    (repeatableKey, { parentPath = [], seedValues = {}, instanceId } = {}) => {
      const repInfo = repeatableMetadata.byPreferredKey.get(repeatableKey);
      if (!repInfo) {
        console.warn(`form0-react-native: unknown RepeatableSection "${repeatableKey}"`);
        return null;
      }

      const newInstance = createEmptyRepeatableInstance(repInfo);
      if (instanceId) {
        newInstance.id = instanceId;
      }
      newInstance.values = { ...newInstance.values, ...(seedValues || {}) };

      updateRepeatableState((prev) =>
        addRepeatableInstanceToState(prev, repeatableKey, newInstance, parentPath)
      );

      return newInstance;
    },
    [repeatableMetadata, updateRepeatableState]
  );

  const updateRepeatableInstance = useCallback(
    (repeatableKey, instanceId, updater, parentPath = []) => {
      updateRepeatableState((prev) =>
        updateRepeatableInstanceInState(prev, repeatableKey, instanceId, updater, parentPath)
      );
    },
    [updateRepeatableState]
  );

  const removeRepeatableInstance = useCallback(
    (repeatableKey, instanceId, parentPath = []) => {
      updateRepeatableState((prev) =>
        removeRepeatableInstanceFromState(prev, repeatableKey, instanceId, parentPath)
      );
    },
    [updateRepeatableState]
  );

  const buildParentValuesForPath = useCallback((path = []) => {
    return buildRepeatableParentValues({
      seedValues: valuesRef.current,
      repeatableState: repeatableStateRef.current,
      path,
    });
  }, []);

  const formRepeatableController = useMemo(
    () => ({
      repeatableMetadata,
      eventDispatch: (...args) => eventDispatchRef.current?.dispatch(...args),
      eventInteraction: (...args) => eventDispatchRef.current?.interaction(...args),
      addInstance: addRepeatableInstance,
      updateInstance: updateRepeatableInstance,
      removeInstance: removeRepeatableInstance,
      getInstances: getRepeatableInstances,
      setInstances: setRepeatableInstances,
      getInstance: getRepeatableInstance,
      buildParentValues: buildParentValuesForPath,
    }),
    [
      addRepeatableInstance,
      buildParentValuesForPath,
      getRepeatableInstance,
      getRepeatableInstances,
      removeRepeatableInstance,
      repeatableMetadata,
      setRepeatableInstances,
      updateRepeatableInstance,
    ]
  );

  // Accepted collection updates replace this owned tree. Public snapshots are cloned below;
  // avoid another complete copy during the render that installs a prepared selection.
  const snapshotRepeatable = repeatableState;
  const submissionSnapshot = useMemo(() => {
    const timestampSnapshot = buildSubmissionTimestampSnapshot(timestamps);

    return {
      raw_values: buildSubmissionRawValues({
        values,
        timestampSnapshot,
        statusFieldName,
        statusValue,
      }),
      repeatable: snapshotRepeatable,
      timestamps: timestampSnapshot,
    };
  }, [snapshotRepeatable, statusFieldName, statusValue, timestamps, values]);

  useEffect(() => {
    submissionSnapshotRef.current = submissionSnapshot;
  }, [submissionSnapshot]);

  useEffect(() => {
    const handleSnapshotChange = onSnapshotChangeRef.current;
    if (typeof handleSnapshotChange !== 'function') {
      return;
    }

    const nextSnapshot = cloneDeep(submissionSnapshot);
    if (!rootChangesRef.current || snapshotBaselineRef.current === null) {
      snapshotBaselineRef.current = nextSnapshot;
      handleSnapshotChange(nextSnapshot, {
        kind: 'seed',
        dirty: false,
      });
      return;
    }

    handleSnapshotChange(nextSnapshot, {
      kind: 'change',
      dirty: !deepEqual(snapshotBaselineRef.current, nextSnapshot),
    });
  }, [submissionSnapshot]);

  const resolveRepeatableInfo = useCallback((field, metadata) => {
    if (!field || !metadata?.repeatableSectionTree) {
      return { repeatableKey: null, repInfo: null };
    }
    const repInfo = field.data_name ? metadata.repeatableSectionTree.get(field.data_name) : null;
    const repeatableKey = repInfo?.preferredKey || field.key || field.data_name;
    return { repeatableKey, repInfo };
  }, []);

  const pushRepeatableScreen = useCallback((screen) => {
    repeatableScreenIdRef.current += 1;
    setRepeatableStack((prev) => [
      ...prev,
      {
        ...screen,
        screenId: `repeatable-screen-${repeatableScreenIdRef.current}`,
      },
    ]);
  }, []);

  const popRepeatableScreen = useCallback(() => {
    setRepeatableStack((prev) => prev.slice(0, -1));
  }, []);

  // A list of the plan's rows marks the one opened last, as on the web.
  const markRepeatableRow = useCallback((screen, markedId) => {
    if (!screen.controller?.buildingPlan) return;
    setRepeatableStack((prev) =>
      prev.map((one) => (one.screenId === screen.screenId ? { ...one, markedId } : one))
    );
  }, []);

  const openRepeatableList = useCallback(
    ({ field, controller, parentPath, markedId = null }) => {
      const { repeatableKey, repInfo } = resolveRepeatableInfo(
        field,
        controller?.repeatableMetadata
      );
      if (!repeatableKey || !repInfo) {
        console.warn('form0-react-native: unable to resolve repeatable metadata.');
        return;
      }
      pushRepeatableScreen({
        type: 'list',
        field,
        repeatableKey,
        repInfo,
        controller,
        parentPath,
        markedId,
      });
    },
    [pushRepeatableScreen, resolveRepeatableInfo]
  );

  const diagnosticSeedSignature = JSON.stringify([
    appliedRendererInitialValues || {},
    initialSnapshotRepeatable || {},
  ]);
  const diagnosticGeneration = useMemo(() => ({}), [finalSchema, diagnosticSeedSignature]);

  const planEvaluator = usePlanEvaluator(finalSchema, engineOptions);
  const openRepeatableEditor = useCallback(
    ({
      field,
      controller,
      parentPath,
      repeatableKey,
      repInfo,
      instanceId,
      instanceIndex,
      mode,
      draft,
      validationFocus,
      buildingPlanFocusPath,
      buildingPlanFocusIssue,
      // Opened from Front: on Front, if it has it.
      buildingPlanOnFront = false,
      // A floor's or a room's fields first, its plan behind them.
      planRaised = false,
    }) => {
      const frozenParentPath = Array.isArray(parentPath) ? cloneDeep(parentPath) : [];
      // The row's position names its screen ("Rooms 2") and its change events. Callers that do
      // not know it (a canvas double tap) get it from the row's siblings; a new row comes last.
      const siblings = controller?.getInstances?.(repeatableKey, frozenParentPath) || [];
      const position = siblings.findIndex((row) => row.id === instanceId);
      const resolvedIndex = instanceIndex ?? (position >= 0 ? position : siblings.length);
      let resolvedInitialInstance =
        mode === 'edit'
          ? cloneDeep(
              controller?.getInstance?.(repeatableKey, instanceId, frozenParentPath) ||
                draft ||
                createEmptyRepeatableInstance(repInfo)
            )
          : cloneDeep(draft || createEmptyRepeatableInstance(repInfo));
      const frozenParentValues = cloneDeep(controller?.buildParentValues?.(frozenParentPath) || {});
      let buildingPlan = null;
      const meta = getBuildingPlanMetadata(finalSchema).find((entry) =>
        entry.repeatables.some((node) => node.preferredKey === repeatableKey)
      );
      if (meta) {
        const floorKey = meta.repeatablesByNodeKey.floors.preferredKey;
        const editor =
          controller.buildingPlan?.editor ||
          createBuildingPlanEditor({
            editingPolicy: { copyCustomAnswersAutomatically: true },
            locale: buildingPlanLocale,
            measurementSystem: buildingPlanMeasurementSystem,
            meta,
            record: {
              values: {},
              repeatable: {
                [floorKey]: controller.getInstances(floorKey, frozenParentPath) || [],
              },
            },
          });
        const path = controller.buildingPlan
          ? [
              ...controller.buildingPlan.path,
              ...frozenParentPath,
              { key: repeatableKey, id: resolvedInitialInstance.id },
            ]
          : [{ key: repeatableKey, id: resolvedInitialInstance.id }];
        const scopeId = generateUuidV7();
        const opened = editor.openRow({
          path,
          scopeId,
          parentScopeId: controller.buildingPlan?.scopeId || null,
          row: resolvedInitialInstance,
        });
        if (opened.issues.length) throw new TypeError(opened.issues[0].message);
        resolvedInitialInstance = opened.row;
        buildingPlan = {
          editor,
          meta,
          path,
          scopeId,
          evaluator: controller.buildingPlan?.evaluator || planEvaluator(),
          evaluationValues: controller.buildingPlan?.evaluationValues || frozenParentValues,
          focusPath: buildingPlanFocusPath,
          focusIssue: buildingPlanFocusIssue,
          onFront: buildingPlanOnFront,
        };
      }

      pushRepeatableScreen({
        type: 'edit',
        buildingPlan,
        planRaised,
        // `overList`: over the list it belongs to, as opened by hand from it.
        openBuildingPlanRow: (config, { overList = false } = {}) => {
          if (overList) openRepeatableList({ ...config, markedId: config.instanceId });
          openRepeatableEditor(config);
        },
        validationFocus,
        field,
        controller,
        parentPath: frozenParentPath,
        repeatableKey,
        repInfo,
        instanceId,
        instanceIndex: resolvedIndex,
        mode,
        draft: resolvedInitialInstance,
        initialInstance: resolvedInitialInstance,
        parentValues: frozenParentValues,
        engineOptions,
        diagnosticGeneration,
        diagnosticInstancePath: buildDiagnosticInstancePath({
          parentInstancePath: controller?.diagnosticInstancePath || [],
          parentPath: frozenParentPath,
          repeatableKey,
          instance: resolvedInitialInstance,
          index: resolvedIndex,
        }),
      });
    },
    [
      engineOptions,
      openRepeatableList,
      pushRepeatableScreen,
      diagnosticGeneration,
      finalSchema,
      planEvaluator,
      buildingPlanLocale,
      buildingPlanMeasurementSystem,
    ]
  );

  validationNavigateRef.current = (issue) => {
    let row = recordCoordinator.capture();
    // An issue below a BuildingPlan floor opens the floor, whose canvas opens the issue's row.
    const planFocus = buildingPlanIssueFocus({
      metadata: getBuildingPlanMetadata(finalSchema),
      record: row,
      instancePath: issue.instancePath,
    });
    const openPath = planFocus
      ? issue.instancePath.slice(0, planFocus.floorDepth + 1)
      : issue.instancePath;
    const parentPath = [];
    for (const [index, part] of openPath.entries()) {
      const rows = row.repeatable?.[part.repeatableKey] || [];
      row =
        part.identity === 'id'
          ? rows.find((item) => (item.id ?? item.record_id) === part.instanceId)
          : rows[part.index];
      if (!row) return;
      if (index < openPath.length - 1)
        parentPath.push({
          key: part.repeatableKey,
          id: row.id ?? row.record_id,
        });
    }
    const part = openPath.at(-1);
    const repInfo = repeatableMetadata.byPreferredKey?.get(part.repeatableKey);
    if (!repInfo) return;
    openRepeatableEditor({
      field: repInfo.field,
      controller: formRepeatableController,
      parentPath,
      repeatableKey: part.repeatableKey,
      repInfo,
      instanceId: row.id ?? row.record_id,
      instanceIndex: part.index,
      mode: 'edit',
      draft: row,
      ...(planFocus
        ? { buildingPlanFocusPath: planFocus.focusPath, buildingPlanFocusIssue: issue }
        : { validationFocus: issue }),
    });
  };

  const renderElements = useCallback(
    (
      items = [],
      {
        state,
        setValue: applyValue,
        readOnly,
        submitCount: localSubmitCount = 0,
        controller,
        parentPath = [],
        onFieldFocus,
        registerFieldContainer,
        registerFieldInput,
        registerSectionContainer,
        theme,
        onFieldChange,
        // Drilldown state passed from parent
        activeDrilldownPath: drilldownPath = [],
        sectionMetadata: sectionMeta = {},
        onDrilldownNavigate,
        parentSectionPath = [],
        // Labels of the inline sections that enclose these elements, outermost first.
        enclosingSections = [],
      }
    ) => {
      const activeDrilldownSectionId =
        drilldownPath.length > 0 ? drilldownPath[drilldownPath.length - 1] : null;
      const activeDrilldownFullPath = activeDrilldownSectionId
        ? sectionMeta?.[activeDrilldownSectionId]?.path || []
        : [];

      // Use a fallback theme if not provided (for backwards compatibility)
      const t = theme || {
        color: {
          background: '#ffffff',
          border: '#e5e7eb',
          section: '#f9fafb',
          sectionBorder: '#e5e7eb',
          sectionHeader: '#111111',
          foreground: '#111111',
          description: '#6b7280',
          buttonBg: '#ff007a',
          buttonFg: '#ffffff',
          buttonHoverBg: '#d6006b',
          cancelBg: '#f3f4f6',
          cancelFg: '#374151',
          cancelHoverBg: '#e5e7eb',
          primary: '#111111',
        },
        spacing: {
          xs: 2,
          sm: 4,
          md: 8,
          lg: 16,
          xl: 24,
        },
        fontSize: {
          xs: 12,
          subtext: 13,
          sm: 14,
          base: 15,
          md: 16,
          lg: 17,
          section: 18,
          xl: 20,
          xxl: 24,
        },
        borderRadius: {
          md: 6,
          lg: 8,
          full: 999,
        },
        fontWeight: {
          bold: '700',
        },
      };

      const sectionBorderColor = t.color.sectionBorder || t.color.border;
      const sectionCardStyle = {
        borderWidth: 1,
        borderColor: sectionBorderColor,
        borderRadius: t.borderRadius?.md ?? 6,
        backgroundColor: t.color.background,
        marginBottom: t.spacing.lg,
        overflow: 'hidden',
        width: '100%',
        alignSelf: 'stretch',
      };
      const sectionHeaderBandStyle = {
        backgroundColor: t.color.section,
        paddingVertical: 12,
        paddingHorizontal: 14,
        minHeight: 44,
        justifyContent: 'center',
        borderBottomWidth: 1,
        borderBottomColor: sectionBorderColor,
      };
      const sectionBodyStyle = {
        paddingVertical: 8,
        paddingHorizontal: 14,
        width: '100%',
        minWidth: 0,
      };

      return items.map((field) => {
        if (!field) return null;
        if (isBuildingPlanInternalCollection(controller?.buildingPlan?.meta, field.data_name))
          return null;
        const planField = controller?.buildingPlan?.editor.fieldState(
          controller.buildingPlan.path,
          field.data_name
        );
        if (planField?.managed) return null;
        const visibilityKey = field.data_name;
        const fieldVisible = visibilityKey
          ? Object.prototype.hasOwnProperty.call(state?.visible || {}, visibilityKey)
            ? state.visible[visibilityKey] !== false
            : field.visible !== false
          : field.visible !== false;
        if (!fieldVisible) return null;

        if (activeDrilldownSectionId) {
          const isWithinActiveFieldBranch =
            parentSectionPath.includes(activeDrilldownSectionId) ||
            isPathPrefix(activeDrilldownFullPath, parentSectionPath);
          if (SECTION_LIKE_TYPES.has(field.type)) {
            const sectionId = field.data_name || field.key;
            if (!sectionId) {
              return null;
            }
            const sectionPath = [...parentSectionPath, sectionId];
            const isAncestorOfActive =
              sectionId !== activeDrilldownSectionId && activeDrilldownFullPath.includes(sectionId);
            const isWithinActiveBranch = sectionPath.includes(activeDrilldownSectionId);

            if (!isAncestorOfActive && !isWithinActiveBranch) {
              return null;
            }

            if (isAncestorOfActive) {
              return (
                <React.Fragment key={sectionId}>
                  {renderElements(field.elements || [], {
                    state,
                    setValue: applyValue,
                    readOnly,
                    submitCount: localSubmitCount,
                    controller,
                    parentPath,
                    onFieldFocus,
                    registerFieldContainer,
                    registerFieldInput,
                    registerSectionContainer,
                    theme,
                    onFieldChange,
                    activeDrilldownPath: drilldownPath,
                    sectionMetadata: sectionMeta,
                    onDrilldownNavigate,
                    parentSectionPath: sectionPath,
                  })}
                </React.Fragment>
              );
            }
          } else if (!isWithinActiveFieldBranch) {
            return null;
          }
        }

        if (field.type === REPEATABLE_TYPE) {
          const { repeatableKey, repInfo } = resolveRepeatableInfo(
            field,
            controller?.repeatableMetadata
          );
          if (!repeatableKey || !repInfo) {
            return null;
          }
          const instances = controller?.getInstances(repeatableKey, parentPath) || [];
          const count = instances.length;
          const countLabel = `${count} item${count === 1 ? '' : 's'}`;
          const countPillStyle = {
            paddingVertical: 2,
            paddingHorizontal: 8,
            borderRadius: 999,
            backgroundColor: count === 0 ? t.color.cancelBg : t.color.bannerEditBg || '#e0e7ff',
          };
          const countTextStyle = {
            fontSize: t.fontSize.xs,
            color: count === 0 ? t.color.description : t.color.bannerEditFg || '#1f2937',
            fontWeight: '600',
          };
          const repeatableSectionId = field.data_name || field.key || null;
          // Drilldown card style - matches web's drilldownInactive
          return (
            <View
              key={field.key || field.data_name}
              ref={
                repeatableSectionId && typeof registerSectionContainer === 'function'
                  ? (node) => registerSectionContainer(repeatableSectionId, node)
                  : undefined
              }
              style={{
                borderWidth: 1,
                borderColor: t.color.sectionBorder || t.color.border,
                borderRadius: 8,
                paddingVertical: 10,
                paddingRight: 10,
                paddingLeft: 20,
                marginBottom: 12,
                backgroundColor: t.color.background,
              }}
            >
              {/* Accent bar: marks a section that opens separately. Inset, so it stays straight. */}
              <View
                pointerEvents="none"
                style={{
                  position: 'absolute',
                  left: 6,
                  top: 8,
                  bottom: 8,
                  width: 4,
                  borderRadius: 2,
                  backgroundColor: t.color.primary,
                }}
              />
              <View
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                }}
              >
                {/* Left side: label and count pill */}
                <View
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    flex: 1,
                    gap: 8,
                  }}
                >
                  <Text
                    style={{
                      fontWeight: '600',
                      fontSize: t.fontSize.base,
                      color: t.color.sectionHeader || t.color.foreground,
                    }}
                    numberOfLines={1}
                  >
                    {field.label || 'Repeatable Section'}
                  </Text>
                  <View style={countPillStyle}>
                    <Text style={countTextStyle}>{countLabel}</Text>
                  </View>
                </View>
                {/* Right side: View button */}
                <Pressable
                  onPress={() => openRepeatableList({ field, controller, parentPath })}
                  style={({ pressed }) => ({
                    flexDirection: 'row',
                    alignItems: 'center',
                    minHeight: 40,
                    paddingVertical: 6,
                    paddingHorizontal: 12,
                    borderRadius: 8,
                    backgroundColor: pressed ? t.color.fillPress : t.color.background,
                    borderWidth: 1,
                    borderColor: t.color.borderStrong || t.color.border,
                    gap: 4,
                  })}
                >
                  <Text
                    style={{
                      color: t.color.foreground,
                      fontWeight: '500',
                      fontSize: t.fontSize.sm,
                    }}
                  >
                    View
                  </Text>
                  <ChevronRight size={16} color={t.color.foreground} strokeWidth={2} />
                </Pressable>
              </View>
            </View>
          );
        }

        if (SECTION_TYPES.has(field.type)) {
          const sectionId = field.data_name || field.key;
          const display =
            field.type === 'BuildingPlanSection' ? 'drilldown' : field.display || 'inline';
          const sectionPath = sectionId ? [...parentSectionPath, sectionId] : parentSectionPath;
          const sectionRef =
            sectionId && typeof registerSectionContainer === 'function'
              ? (node) => registerSectionContainer(sectionId, node)
              : undefined;

          // Handle drilldown sections
          if (display === 'drilldown' && sectionId) {
            const sectionInfo = sectionMeta[sectionId];
            const sectionDrilldownPath = sectionInfo?.drilldownPath ?? [];
            const isDescendantOfActive =
              drilldownPath.length > 0 ? isPathPrefix(drilldownPath, sectionDrilldownPath) : false;
            const isOnActivePath = isPathPrefix(sectionDrilldownPath, drilldownPath);
            const isCurrentLevelActive =
              isOnActivePath && sectionDrilldownPath.length === drilldownPath.length;

            // If there's an active drilldown and this section is not on the path, hide it
            if (drilldownPath.length > 0 && !isOnActivePath && !isDescendantOfActive) {
              return null;
            }

            const shouldRenderPreviewState =
              !isOnActivePath && (!drilldownPath.length || isDescendantOfActive);

            // If not active, render as drilldown card
            if (shouldRenderPreviewState) {
              return (
                <View
                  key={sectionId}
                  ref={sectionRef}
                  style={{
                    borderWidth: 1,
                    borderColor: t.color.sectionBorder || t.color.border,
                    borderRadius: 8,
                    paddingVertical: 10,
                    paddingRight: 10,
                    paddingLeft: 20,
                    marginBottom: 12,
                    backgroundColor: t.color.background,
                  }}
                >
                  {/* Accent bar: marks a section that opens separately. Inset, so it stays straight. */}
                  <View
                    pointerEvents="none"
                    style={{
                      position: 'absolute',
                      left: 6,
                      top: 8,
                      bottom: 8,
                      width: 4,
                      borderRadius: 2,
                      backgroundColor: t.color.primary,
                    }}
                  />
                  <View
                    style={{
                      flexDirection: 'row',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                    }}
                  >
                    <Text
                      style={{
                        fontWeight: '600',
                        fontSize: t.fontSize.base,
                        color: t.color.sectionHeader || t.color.foreground,
                        flex: 1,
                      }}
                      numberOfLines={1}
                    >
                      {field.label || 'Section'}
                    </Text>
                    <Pressable
                      onPress={() => onDrilldownNavigate?.(sectionId)}
                      style={({ pressed }) => ({
                        flexDirection: 'row',
                        alignItems: 'center',
                        minHeight: 40,
                        paddingVertical: 6,
                        paddingHorizontal: 12,
                        borderRadius: 8,
                        backgroundColor: pressed ? t.color.fillPress : t.color.background,
                        borderWidth: 1,
                        borderColor: t.color.borderStrong || t.color.border,
                        gap: 4,
                      })}
                    >
                      <Text
                        style={{
                          color: t.color.foreground,
                          fontWeight: '500',
                          fontSize: t.fontSize.sm,
                        }}
                      >
                        View
                      </Text>
                      <ChevronRight size={16} color={t.color.foreground} strokeWidth={2} />
                    </Pressable>
                  </View>
                </View>
              );
            }

            if (!isCurrentLevelActive) {
              // Ancestor of active - just render children without section wrapper
              return (
                <React.Fragment key={sectionId}>
                  {renderElements(field.elements || [], {
                    state,
                    setValue: applyValue,
                    readOnly,
                    submitCount: localSubmitCount,
                    controller,
                    parentPath,
                    onFieldFocus,
                    registerFieldContainer,
                    registerFieldInput,
                    registerSectionContainer,
                    theme,
                    onFieldChange,
                    activeDrilldownPath: drilldownPath,
                    sectionMetadata: sectionMeta,
                    onDrilldownNavigate,
                    parentSectionPath: sectionPath,
                  })}
                </React.Fragment>
              );
            }

            // If this section is active render with header and content
            if (isCurrentLevelActive) {
              // Active drilldown section - render with header and content
              return (
                <View key={sectionId} ref={sectionRef} style={sectionCardStyle}>
                  {field.label || field.description ? (
                    <View style={sectionHeaderBandStyle}>
                      {field.label ? (
                        <Text
                          style={{
                            fontWeight: t.fontWeight.bold,
                            fontSize: t.fontSize.section || t.fontSize.lg,
                            color: t.color.sectionHeader || t.color.foreground,
                          }}
                        >
                          <BuildingPlanFieldLabel field={field} />
                        </Text>
                      ) : null}
                      {field.description ? (
                        <Text
                          style={{
                            color: t.color.description,
                            marginTop: t.spacing.xs,
                            fontSize: t.fontSize.sm,
                          }}
                        >
                          {field.description}
                        </Text>
                      ) : null}
                    </View>
                  ) : null}
                  <View style={sectionBodyStyle}>
                    {renderElements(field.elements || [], {
                      state,
                      setValue: applyValue,
                      readOnly,
                      submitCount: localSubmitCount,
                      controller,
                      parentPath,
                      onFieldFocus,
                      registerFieldContainer,
                      registerFieldInput,
                      registerSectionContainer,
                      theme,
                      onFieldChange,
                      activeDrilldownPath: drilldownPath,
                      sectionMetadata: sectionMeta,
                      onDrilldownNavigate,
                      parentSectionPath: sectionPath,
                    })}
                  </View>
                </View>
              );
            }
          }

          // Inline section (default). Nested sections are flat: only the outermost one is a card;
          // deeper ones keep a full-width header band that shows the path to them.
          const isNestedSection = enclosingSections.length > 0;
          return (
            <View
              key={sectionId || Math.random().toString(36)}
              ref={sectionRef}
              style={
                isNestedSection
                  ? {
                      marginTop: 8,
                      marginHorizontal: -sectionBodyStyle.paddingHorizontal,
                      width: 'auto',
                      alignSelf: 'stretch',
                    }
                  : sectionCardStyle
              }
            >
              {field.label || field.description ? (
                <View
                  style={
                    isNestedSection
                      ? {
                          ...sectionHeaderBandStyle,
                          paddingVertical: 8,
                          minHeight: 36,
                          backgroundColor: t.color.fill || t.color.section,
                          borderTopWidth: 1,
                          borderTopColor: sectionBorderColor,
                        }
                      : sectionHeaderBandStyle
                  }
                >
                  {field.label ? (
                    <Text
                      style={{
                        fontWeight: t.fontWeight.bold,
                        fontSize: isNestedSection ? t.fontSize.sm : t.fontSize.base,
                        color: t.color.sectionHeader || t.color.foreground,
                      }}
                    >
                      {isNestedSection ? (
                        <Text style={{ fontWeight: t.fontWeight.medium, color: t.color.description }}>
                          {enclosingSections.length > 2 ? '… › ' : ''}
                          {enclosingSections.slice(-2).join(' › ')} ›{' '}
                        </Text>
                      ) : null}
                      <BuildingPlanFieldLabel field={field} />
                    </Text>
                  ) : null}
                  {field.description ? (
                    <Text
                      style={{
                        color: t.color.description,
                        marginTop: t.spacing.xs,
                        fontSize: t.fontSize.sm,
                      }}
                    >
                      {field.description}
                    </Text>
                  ) : null}
                </View>
              ) : null}
              <View style={sectionBodyStyle}>
                {renderElements(field.elements || [], {
                  state,
                  setValue: applyValue,
                  readOnly,
                  submitCount: localSubmitCount,
                  controller,
                  parentPath,
                  onFieldFocus,
                  registerFieldContainer,
                  registerFieldInput,
                  registerSectionContainer,
                  theme,
                  onFieldChange,
                  activeDrilldownPath: drilldownPath,
                  sectionMetadata: sectionMeta,
                  onDrilldownNavigate,
                  parentSectionPath: sectionPath,
                  enclosingSections: field.label
                    ? [...enclosingSections, field.label]
                    : enclosingSections,
                })}
              </View>
            </View>
          );
        }

        const dataName = field.data_name;
        if (dataName && state?.visible?.[dataName] === false) {
          return null;
        }

        const fieldValue = dataName ? state?.values?.[dataName] : null;
        const fieldRequired = dataName ? Boolean(state?.required?.[dataName]) : false;
        const fieldReadOnly =
          readOnly ||
          (dataName ? Boolean(state?.read_only?.[dataName]) : false) ||
          field.type === 'TitleField';
        const engineError = dataName ? state?.errors?.[dataName] : null;
        const requiredError =
          fieldRequired && localSubmitCount > 0 && isFieldValueEmpty(field, fieldValue)
            ? 'This field is required'
            : null;
        const fieldError = engineError || requiredError;

        return (
          <HighlightableField
            key={field.key || dataName}
            name={dataName}
            ref={
              dataName && typeof registerFieldContainer === 'function'
                ? (node) => registerFieldContainer(dataName, node)
                : undefined
            }
          >
            <FieldRenderer
              {...buildingPlanFieldPresentation(
                planField,
                fieldReadOnly,
                controller,
                buildingPlanPresentation,
                Boolean(state?.refused?.[dataName])
              )}
              field={field}
              value={fieldValue}
              readOnly={fieldReadOnly}
              required={fieldRequired}
              error={fieldError}
              labelPosition={labelPosition}
              labelWidthPercent={labelWidthPercent}
              onFocus={onFieldFocus}
              eventInteractions={controller?.eventInteraction}
              onFinishTyping={controller?.finishTyping}
              inputRef={
                dataName && typeof registerFieldInput === 'function'
                  ? (node) => registerFieldInput(dataName, node, fieldReadOnly)
                  : undefined
              }
              onChange={(val) => {
                if (!dataName) {
                  return;
                }
                if (typeof onFieldChange === 'function') {
                  onFieldChange(field, val, applyValue);
                  return;
                }
                applyValue(dataName, val);
              }}
            />
          </HighlightableField>
        );
      });
    },
    [
      labelPosition,
      labelWidthPercent,
      openRepeatableEditor,
      openRepeatableList,
      resolveRepeatableInfo,
      sectionMetadata,
    ]
  );

  const canSubmit = !isReadOnly && typeof onSubmit === 'function';
  const canSave = !isReadOnly && typeof onSave === 'function';
  const hasSubmitHandler = typeof onSubmit === 'function';
  const hasSaveHandler = typeof onSave === 'function';
  const useSaveAction = primaryActionMode === 'save' && typeof onSave === 'function';
  const canPrimaryAction = useSaveAction ? canSave : canSubmit;
  const hasPrimaryAction = useSaveAction ? hasSaveHandler : hasSubmitHandler;
  const activeRepeatableScreen = repeatableStack[repeatableStack.length - 1] || null;
  const resolvedPrimaryActionLabel =
    typeof primaryActionLabel === 'string' && primaryActionLabel.trim().length > 0
      ? primaryActionLabel.trim()
      : primaryActionMode === 'save'
        ? 'Save'
        : 'Submit';

  const cancelRoot = useCallback(async () => {
    const result = await rootEvents.close(true);
    if (result.status === 'completed') onRequestClose?.({ reason: 'cancel' });
  }, [rootEvents.close, onRequestClose]);

  // Request cancel with discard confirmation if there are changes
  const requestCancel = useCallback(() => {
    if (typeof onRequestClose !== 'function') {
      return;
    }

    if (hasChanges) {
      Alert.alert('Discard changes?', 'You have unsaved changes that will be lost.', [
        { text: 'Keep Editing', style: 'cancel' },
        {
          text: 'Discard',
          style: 'destructive',
          onPress: cancelRoot,
        },
      ]);
    } else {
      cancelRoot();
    }
  }, [hasChanges, onRequestClose, cancelRoot]);

  // Handle form submission
  const handleFormSubmit = useCallback(async () => {
    setSubmitCount((count) => count + 1);

    if (rootEvents.record || rootEvents.lifecycle) {
      if (managedSaveBusyRef.current) return;
      managedSaveBusyRef.current = true;
      let stage = 'preparation';
      try {
        const prepared = await submissionReview.prepare('submit');
        submissionReporter.result('Submit', stage, prepared);
        if (!prepared.eligible || !onSubmit) {
          if (prepared.validationSummary?.hasErrors)
            navigateToRootValidationIssue(getFirstValidationIssue(prepared.validationSummary));
          return;
        }
        stage = 'onSubmit';
        await onSubmit(prepared.payload, prepared.meta);
        stage = 'acknowledgement';
        const acknowledged = rootEvents.controller?.acknowledgeSave({
          preparationId: prepared.preparationId,
        });
        submissionReporter.result('Submit', stage, acknowledged);
      } catch (error) {
        submissionReporter.failure('Submit', stage, error);
        recordCoordinator?.cancelPreparation();
        /* Keep the editor available for retry. */
      } finally {
        managedSaveBusyRef.current = false;
      }
      return;
    }
    const validationSummary = rootValidationSummary;
    if (validationSummary?.hasErrors || !onSubmit) {
      if (validationSummary?.hasErrors) {
        submissionReporter.blocked('Submit');
        navigateToRootValidationIssue(getFirstValidationIssue(validationSummary));
      }
      return;
    }

    const submittedAt = new Date().toISOString();
    touchUpdatedAt(submittedAt);
    const submissionValues = submit();
    const timestampSnapshot = buildSubmissionTimestampSnapshot(timestampsRef.current, submittedAt);
    const submission = buildStructuredSubmission({
      schema: finalSchema,
      values: submissionValues,
      repeatable: repeatableStateRef.current,
      fieldKeyMode,
      timestamps: timestampSnapshot,
    });

    try {
      await onSubmit(submission.structuredRecord, {
        repeatable: submission.repeatable,
        rawValues: submission.rawValues,
        validationSummary,
        timestamps: submission.timestamps,
      });
    } catch (error) {
      submissionReporter.failure('Submit', 'onSubmit', error);
    }
  }, [
    fieldKeyMode,
    finalSchema,
    navigateToRootValidationIssue,
    onSubmit,
    rootValidationSummary,
    rootEvents.lifecycle,
    rootEvents.prepare,
    rootEvents.controller,
    rootEvents.record,
    recordCoordinator,
    submissionReview.prepare,
    submit,
    timestampsRef,
    touchUpdatedAt,
    submissionReporter,
  ]);

  const handleFormSave = useCallback(async () => {
    if (!onSave) {
      return;
    }

    setSubmitCount((count) => count + 1);
    if (rootEvents.record || rootEvents.lifecycle) {
      if (managedSaveBusyRef.current) return;
      managedSaveBusyRef.current = true;
      let stage = 'preparation';
      try {
        const prepared = await submissionReview.prepare('draft');
        submissionReporter.result('Draft save', stage, prepared);
        if (prepared.eligible) {
          stage = 'onSave';
          await onSave(prepared.payload, prepared.meta);
          stage = 'acknowledgement';
          const acknowledged = rootEvents.controller?.acknowledgeSave({
            preparationId: prepared.preparationId,
          });
          submissionReporter.result('Draft save', stage, acknowledged);
        }
      } catch (error) {
        submissionReporter.failure('Draft save', stage, error);
        recordCoordinator?.cancelPreparation();
        /* Persistence remains application-owned. */
      } finally {
        managedSaveBusyRef.current = false;
      }
      return;
    }
    const savedAt = new Date().toISOString();
    touchUpdatedAt(savedAt);
    const timestampSnapshot = buildSubmissionTimestampSnapshot(timestampsRef.current, savedAt);
    const nextSnapshot = {
      raw_values: buildSubmissionRawValues({
        values: valuesRef.current,
        timestampSnapshot,
        statusFieldName,
        statusValue,
      }),
      repeatable: cloneDeep(repeatableStateRef.current),
      timestamps: timestampSnapshot,
    };

    try {
      await onSave(nextSnapshot, {
        validationSummary: rootValidationSummary,
        dirty: hasChanges,
      });
    } catch (error) {
      submissionReporter.failure('Draft save', 'onSave', error);
    }
  }, [
    hasChanges,
    rootEvents.lifecycle,
    rootEvents.prepare,
    rootEvents.controller,
    rootEvents.record,
    recordCoordinator,
    submissionReview.prepare,
    onSave,
    submissionReporter,
    rootValidationSummary,
    statusFieldName,
    statusValue,
    timestampsRef,
    touchUpdatedAt,
  ]);

  const handlePrimaryAction = useSaveAction ? handleFormSave : handleFormSubmit;

  const buildingPlanMetadata = useMemo(() => getBuildingPlanMetadata(finalSchema), [finalSchema]);
  const getRepeatableEntryTitle = useCallback(
    (field, instance, index, repeatableKey) => {
      // BuildingPlan rows carry their own name: floor and room names, wall labels.
      const planTitle = buildingPlanRowTitle({
        metadata: buildingPlanMetadata,
        repeatableKey: repeatableKey || field?.key || field?.data_name,
        row: instance,
      });
      if (planTitle) return planTitle;
      const descriptor = titleDatasets.byRepeatableKey.get(field?.key || field?.data_name);
      return (
        resolveDatasetRowTitle(descriptor, instance?.values || {}) ||
        `${field?.label || 'Entry'} ${index + 1}`
      );
    },
    [buildingPlanMetadata, titleDatasets]
  );

  const handleRepeatableSave = useCallback(
    async (screen, payload, beforeClose) => {
      if (!screen?.controller) {
        return;
      }
      const { repeatableKey, parentPath, mode: saveMode, instanceId } = screen;
      if (screen.buildingPlan) {
        const { editor, path, scopeId } = screen.buildingPlan;
        const updated = await settleBuildingPlanQuestions(
          editor,
          editor.updateRow(scopeId, payload),
          requestMessageBox
        );
        if (updated.status !== 'applied')
          throw new TypeError('Resolve or cancel the pending BuildingPlan edit before saving.');
        if (updated.issues.length) throw new TypeError(updated.issues[0].message);
        const saved = editor.getRow(path);
        payload = { ...saved, ...payload, values: saved.values, repeatable: saved.repeatable };
        const accepted = editor.acceptRow(scopeId);
        if (accepted.issues.length) throw new TypeError(accepted.issues[0].message);
        if (screen.controller.buildingPlan) {
          if (eventSession.config.lifecycle)
            screen.controller.eventDispatch?.(
              'change',
              repeatableChangeMetadata(
                screen.controller,
                repeatableKey,
                payload.id,
                parentPath,
                saveMode === 'edit' ? 'edit' : 'add',
                screen.instanceIndex
              ),
              screen.field?.data_name
            );
          if (beforeClose && (await beforeClose()).status !== 'completed') return;
          popRepeatableScreen();
          return;
        }
      }

      if (saveMode === 'edit' && typeof screen.controller.updateInstance === 'function') {
        screen.controller.updateInstance(repeatableKey, instanceId, () => payload, parentPath);
      } else if (saveMode !== 'edit' && typeof screen.controller.addInstance === 'function') {
        screen.controller.addInstance(repeatableKey, {
          parentPath,
          instanceId: payload.id,
          seedValues: payload.values,
        });
        if (payload.repeatable && typeof screen.controller.updateInstance === 'function') {
          screen.controller.updateInstance(
            repeatableKey,
            payload.id,
            (current) => ({
              ...current,
              ...payload,
            }),
            parentPath
          );
        }
      } else {
        const existing = screen.controller.getInstances(repeatableKey, parentPath);
        if (saveMode === 'edit') {
          const next = existing.map((instance) =>
            instance.id === instanceId ? payload : instance
          );
          screen.controller.setInstances(repeatableKey, next, parentPath);
        } else {
          screen.controller.setInstances(repeatableKey, [...existing, payload], parentPath);
        }
      }
      if (eventSession.config.lifecycle)
        screen.controller.eventDispatch?.(
          'change',
          repeatableChangeMetadata(
            screen.controller,
            repeatableKey,
            payload.id,
            parentPath,
            saveMode === 'edit' ? 'edit' : 'add',
            screen.instanceIndex
          ),
          screen.field?.data_name
        );
      markRootDirty();
      touchUpdatedAt();
      if (beforeClose && (await beforeClose()).status !== 'completed') return;
      popRepeatableScreen();
    },
    [markRootDirty, popRepeatableScreen, touchUpdatedAt, eventSession]
  );

  const requestRepeatableRemoval = useCallback(
    (screen, instanceId) => {
      if (!screen?.controller || instanceId == null) {
        return;
      }
      const instance = screen.controller.getInstance?.(
        screen.repeatableKey,
        instanceId,
        screen.parentPath
      );
      const instances =
        screen.controller.getInstances?.(screen.repeatableKey, screen.parentPath) || [];
      const index = instances.findIndex((entry) => entry.id === instanceId);

      let buildingPlanRemoval = null;
      const context = screen.controller.buildingPlan;
      const meta =
        context?.meta ||
        getBuildingPlanMetadata(finalSchema).find(
          (entry) => entry.repeatablesByNodeKey.floors.preferredKey === screen.repeatableKey
        );
      if (meta) {
        const editor =
          context?.editor ||
          createBuildingPlanEditor({
            editingPolicy: { copyCustomAnswersAutomatically: true },
            locale: buildingPlanLocale,
            measurementSystem: buildingPlanMeasurementSystem,
            meta,
            record: {
              values: {},
              repeatable: { [screen.repeatableKey]: instances },
            },
          });
        const path = context
          ? [
              ...context.path,
              ...(screen.parentPath || []),
              { key: screen.repeatableKey, id: instanceId },
            ]
          : [{ key: screen.repeatableKey, id: instanceId }];
        const preview = editor.removeRow(path, {
          scopeId: context?.scopeId || null,
          preview: true,
        });
        buildingPlanRemoval = {
          editor,
          path,
          scopeId: context?.scopeId || null,
          root: !context,
          warning: buildingPlanIssueMessages(preview.issues).join(' '),
        };
      }
      setPendingRepeatableRemoval({
        buildingPlanRemoval,
        controller: screen.controller,
        repeatableKey: screen.repeatableKey,
        parentPath: screen.parentPath,
        instanceId,
        fieldName: screen.field?.data_name,
        instanceIndex: index,
        entryTitle: getRepeatableEntryTitle(
          screen.field,
          instance,
          Math.max(index, 0),
          screen.repeatableKey
        ),
        warning: buildingPlanRemoval?.warning || null,
      });
    },
    [getRepeatableEntryTitle, buildingPlanLocale, buildingPlanMeasurementSystem]
  );

  const dismissRepeatableRemoval = useCallback(() => {
    setPendingRepeatableRemoval(null);
  }, []);

  const confirmRepeatableRemoval = useCallback(async () => {
    if (!pendingRepeatableRemoval?.controller) {
      setPendingRepeatableRemoval(null);
      return;
    }

    if (pendingRepeatableRemoval.buildingPlanRemoval) {
      const planned = pendingRepeatableRemoval.buildingPlanRemoval;
      setPendingRepeatableRemoval(null);
      const result = await settleBuildingPlanQuestions(
        planned.editor,
        planned.editor.removeRow(planned.path, { scopeId: planned.scopeId }),
        requestMessageBox
      );
      if (result.status !== 'applied') return;
      if (result.issues.length) {
        Alert.alert('Cannot remove entry', buildingPlanIssueMessages(result.issues).join(' '));
        return;
      }
      if (planned.root)
        pendingRepeatableRemoval.controller.setInstances(
          pendingRepeatableRemoval.repeatableKey,
          result.record.repeatable[pendingRepeatableRemoval.repeatableKey] || [],
          pendingRepeatableRemoval.parentPath
        );
    } else if (typeof pendingRepeatableRemoval.controller.removeInstance === 'function') {
      pendingRepeatableRemoval.controller.removeInstance(
        pendingRepeatableRemoval.repeatableKey,
        pendingRepeatableRemoval.instanceId,
        pendingRepeatableRemoval.parentPath
      );
    } else {
      const currentInstances =
        pendingRepeatableRemoval.controller.getInstances?.(
          pendingRepeatableRemoval.repeatableKey,
          pendingRepeatableRemoval.parentPath
        ) || [];
      pendingRepeatableRemoval.controller.setInstances?.(
        pendingRepeatableRemoval.repeatableKey,
        currentInstances.filter((instance) => instance.id !== pendingRepeatableRemoval.instanceId),
        pendingRepeatableRemoval.parentPath
      );
    }

    if (eventSession.config.lifecycle) {
      const { controller, repeatableKey, instanceId, parentPath, fieldName, instanceIndex } =
        pendingRepeatableRemoval;
      controller.eventDispatch?.(
        'change',
        repeatableChangeMetadata(
          controller,
          repeatableKey,
          instanceId,
          parentPath,
          'remove',
          instanceIndex
        ),
        fieldName
      );
    }
    markRootDirty();
    touchUpdatedAt();
    setPendingRepeatableRemoval(null);
  }, [markRootDirty, pendingRepeatableRemoval, touchUpdatedAt, eventSession, requestMessageBox]);

  const formName =
    resolveDatasetRowTitle(titleDatasets.root, values) || finalSchema?.form?.name || null;

  // Render the main form content (with themed background)
  const renderMainFormContent = (theme) => {
    const planField =
      activeDrilldownSectionInfo?.type === 'BuildingPlanSection'
        ? activeDrilldownSectionInfo.field
        : null;
    const planMeta = planField?.building_plan?.meta;
    const floorInfo =
      planMeta &&
      repeatableMetadata.byPreferredKey?.get(planMeta.repeatablesByNodeKey.floors.preferredKey);
    // A plan saved by a newer version: its message in the canvas's place, no Floors list.
    const newerInPlan = planMeta ? findNewerPlan([planMeta], repeatableState) : null;

    const renderOptions = {
      state: { values, visible, required, read_only, errors },
      setValue,
      readOnly: isReadOnly,
      submitCount,
      controller: formRepeatableController,
      parentPath: [],
      onFieldFocus: mainScroll.onFieldFocus,
      registerFieldContainer: registerRootFieldContainer,
      registerFieldInput: registerRootFieldInput,
      registerSectionContainer: registerRootSectionContainer,
      theme,
      onFieldChange: handleRootFieldValueChange,
      // Drilldown state for section rendering
      activeDrilldownPath,
      sectionMetadata,
      onDrilldownNavigate: pushDrilldownSection,
      parentSectionPath: [],
    };

    const activeSectionBody = renderActiveDrilldownSectionBody({
      sectionInfo: activeDrilldownSectionInfo,
      renderElements,
      renderOptions,
      registerSectionContainer: registerRootSectionContainer,
      theme,
    });

    return (
      <KeyboardFormScrollView
        keyboard={mainScroll}
        contentContainerStyle={{ padding: 16 }}
        style={{ backgroundColor: theme.color.background }}
      >
        {newerInPlan && <NewerPlanPanel newer={newerInPlan} />}
        {!newerInPlan && planMeta?.version === 2 && (
          <PlanStill
            meta={planMeta}
            record={{ values, repeatable: repeatableState }}
            readOnly={isReadOnly}
            lastFloor={lastPlanFloor}
            onAddFloor={() => {
              const draft = createEmptyRepeatableInstance(floorInfo);
              lastPlanFloor.current = draft.id;
              openRepeatableEditor({
                field: floorInfo.field,
                controller: formRepeatableController,
                parentPath: [],
                repeatableKey: floorInfo.preferredKey,
                repInfo: floorInfo,
                instanceId: draft.id,
                mode: 'create',
                draft,
              });
            }}
            onOpenFloor={(rowId) => {
              const rows = repeatableState[floorInfo.preferredKey] || [];
              const instanceIndex = rows.findIndex((row) => row.id === rowId);
              if (instanceIndex < 0) return;
              lastPlanFloor.current = rowId;
              openRepeatableEditor({
                field: floorInfo.field,
                controller: formRepeatableController,
                parentPath: [],
                repeatableKey: floorInfo.preferredKey,
                repInfo: floorInfo,
                instanceId: rowId,
                instanceIndex,
                mode: 'edit',
              });
            }}
          />
        )}
        {newerInPlan ? null : activeSectionBody || renderElements(elements, renderOptions)}
      </KeyboardFormScrollView>
    );
  };

  const renderRepeatableScreens = (theme) => (
    <View style={{ flex: 1 }}>
      {repeatableStack.map((screen, index) => {
        const isActive = index === repeatableStack.length - 1;
        const screenNode =
          screen.type === 'list' ? (
            <RepeatableListScreen
              screen={screen}
              isActive={isActive}
              onBack={popRepeatableScreen}
              onEdit={(instanceId) => {
                markRepeatableRow(screen, instanceId);
                openRepeatableEditor({
                  ...screen,
                  instanceId,
                  instanceIndex: Math.max(
                    screen.controller
                      ?.getInstances(screen.repeatableKey, screen.parentPath)
                      ?.findIndex((instance) => instance.id === instanceId) ?? 0,
                    0
                  ),
                  mode: 'edit',
                });
              }}
              onAdd={() => {
                const draft = createEmptyRepeatableInstance(screen.repInfo);
                openRepeatableEditor({
                  ...screen,
                  instanceId: draft.id,
                  instanceIndex:
                    screen.controller?.getInstances(screen.repeatableKey, screen.parentPath)
                      ?.length || 0,
                  mode: 'create',
                  draft,
                });
              }}
              onRemove={(instanceId) => requestRepeatableRemoval(screen, instanceId)}
              getEntryTitle={getRepeatableEntryTitle}
              readOnly={isReadOnly || screen.controller?.canEdit?.() === false}
              theme={theme}
            />
          ) : (
            <RepeatableEditorScreen
              screen={screen}
              engineOptions={engineOptions}
              eventSession={eventSession}
              diagnosticsActive={screen.diagnosticGeneration === diagnosticGeneration}
              schema={finalSchema}
              isActive={isActive}
              onBack={popRepeatableScreen}
              onSave={handleRepeatableSave}
              onRemoveRow={requestRepeatableRemoval}
              submissionReporter={submissionReporter}
              renderElements={renderElements}
              labelPosition={labelPosition}
              labelWidthPercent={labelWidthPercent}
              readOnly={isReadOnly || screen.controller?.canEdit?.() === false}
              // Existing rows open in the record's current mode unless the host asks otherwise.
              initialMode={repeatableEntryMode ?? interactionMode}
              validateBeforeSave
              keyboardScrollOffset={keyboardScrollOffset}
              keyboardToolbar={keyboardToolbar}
              theme={theme}
              forceShowNavigationPanel={forceShowNavigationPanel}
            />
          );

        return (
          <View
            key={screen.screenId}
            style={{
              flex: 1,
              display: isActive ? 'flex' : 'none',
            }}
          >
            {screenNode}
          </View>
        );
      })}
      <RepeatableRemoveDialog
        visible={Boolean(pendingRepeatableRemoval)}
        entryTitle={pendingRepeatableRemoval?.entryTitle || null}
        warning={pendingRepeatableRemoval?.warning || null}
        onCancel={dismissRepeatableRemoval}
        onConfirm={confirmRepeatableRemoval}
      />
    </View>
  );

  return (
    <ThemeProvider colorMode={colorMode} customTheme={customTheme}>
      <RecordReviewBoundary
        issues={rootEvents.issues}
        state={submissionReview}
        schema={finalSchema}
        snapshot={recordCoordinator?.capture()}
        messages={submissionOptions?.messages}
        pending={persistedFreshness?.status === 'pending'}
      >
        <ImageResolverProvider resolver={imageResolver}>
          <PlanGLProvider glView={buildingPlanGLView}>
            <MediaPickerProvider picker={mediaPicker}>
              <FieldRegistryProvider registry={registry} renderers={renderers}>
                <FieldHighlightProvider value={rootHighlight}>
                  <PlanFindingsProvider value={findingsOnPlans}>
                    <FormRendererInner
                      showHeader={showHeader}
                      activeRepeatableScreen={activeRepeatableScreen}
                      formName={formName}
                      interactionMode={interactionMode}
                      requestCancel={typeof onRequestClose === 'function' ? requestCancel : undefined}
                      handlePrimaryAction={hasPrimaryAction ? handlePrimaryAction : undefined}
                      enterEditMode={enterEditMode}
                      editBlocked={Boolean(newerPlan)}
                      canPrimaryAction={canPrimaryAction}
                      primaryActionMode={primaryActionMode}
                      primaryActionLabel={resolvedPrimaryActionLabel}
                      headerAccessory={headerAccessory}
                      showPrimaryActionsInViewMode={showPrimaryActionsInViewMode}
                      canOpenNavigationSheet={rootNavigationPanelAvailable}
                      navigationSections={sectionTree}
                      navigationIssues={showRootValidationList ? rootNavigationIssues : []}
                      navigationValidationEnabled={submitCount > 0}
                      onNavigateToSection={navigateToRootSection}
                      onSelectValidationIssue={navigateToRootValidationIssue}
                      activeNavigationSectionId={activeDrilldownSectionId}
                      renderRepeatableScreens={renderRepeatableScreens}
                      renderMainFormContent={renderMainFormContent}
                      // Drilldown state props
                      isRootPage={isRootPage}
                      isNestedDrilldownPage={isNestedDrilldownPage}
                      isRepeatableFirstPage={isRepeatableFirstPage}
                      activeDrilldownSectionInfo={activeDrilldownSectionInfo}
                      popDrilldownLevel={popDrilldownLevel}
                    />
                  </PlanFindingsProvider>
                  <OperationAlertDialog
                    visible={Boolean(activeAlert)}
                    alert={activeAlert}
                    onClose={closeAlert}
                  />
                </FieldHighlightProvider>
              </FieldRegistryProvider>
            </MediaPickerProvider>
          </PlanGLProvider>
        </ImageResolverProvider>
      </RecordReviewBoundary>
    </ThemeProvider>
  );
}

/**
 * Inner component that has access to theme context
 */
function FormRendererInner({
  showHeader,
  activeRepeatableScreen,
  formName,
  interactionMode,
  requestCancel,
  handlePrimaryAction,
  enterEditMode,
  editBlocked = false,
  canPrimaryAction,
  primaryActionMode,
  primaryActionLabel,
  headerAccessory,
  showPrimaryActionsInViewMode,
  canOpenNavigationSheet,
  navigationSections,
  navigationIssues,
  navigationValidationEnabled,
  onNavigateToSection,
  onSelectValidationIssue,
  activeNavigationSectionId,
  renderRepeatableScreens,
  renderMainFormContent,
  // Drilldown state props
  isRootPage,
  isNestedDrilldownPage,
  isRepeatableFirstPage,
  activeDrilldownSectionInfo,
  popDrilldownLevel,
}) {
  const { theme } = useTheme();
  const isReadOnly = interactionMode === 'readonly';
  const [navigationSheetVisible, setNavigationSheetVisible] = useState(false);
  const sheet = useNavigationSheetActions(setNavigationSheetVisible);

  // Compute header actions based on drilldown state (matching web logic)
  const headerActions = useMemo(() => {
    let leftAction = null;
    let rightAction = null;
    let secondaryRightAction = null;

    // Left action: Back on every drill-down page, Cancel on the root
    if (isNestedDrilldownPage || isRepeatableFirstPage) {
      leftAction = {
        id: 'back',
        label: 'Back',
        variant: 'back',
        onPress: popDrilldownLevel,
      };
    } else if (isRootPage && typeof requestCancel === 'function') {
      // Root page: show Cancel
      leftAction = {
        id: 'cancel-root',
        label: 'Cancel',
        variant: 'cancel',
        onPress: requestCancel,
      };
    }

    if (isReadOnly && typeof enterEditMode === 'function') {
      // A newer plan (unit 7): Edit stays in its place, disabled; the dialog said why.
      rightAction = {
        id: 'enter-edit-mode',
        label: 'Edit',
        variant: 'edit',
        // The button ignores a press while disabled (`form-action-button.jsx`).
        onPress: enterEditMode,
        disabled: editBlocked,
      };
      return { leftAction, rightAction, secondaryRightAction };
    }

    // Right action: Submit or Save on the root only (edit mode only)
    if (isRootPage && typeof handlePrimaryAction === 'function') {
      rightAction = {
        id: primaryActionMode === 'save' ? 'save' : 'submit',
        label: primaryActionLabel,
        variant: 'primary',
        onPress: handlePrimaryAction,
        disabled: !canPrimaryAction,
      };
    }
    // Note: Add button for repeatable first page is handled in RepeatableListScreen

    return { leftAction, rightAction, secondaryRightAction };
  }, [
    canPrimaryAction,
    editBlocked,
    enterEditMode,
    handlePrimaryAction,
    isNestedDrilldownPage,
    isReadOnly,
    isRepeatableFirstPage,
    isRootPage,
    primaryActionLabel,
    primaryActionMode,
    popDrilldownLevel,
    requestCancel,
  ]);

  // Get the title to show in header (section name when drilled down, form name otherwise)
  const headerTitle = activeDrilldownSectionInfo?.label || formName;

  return (
    <View style={{ flex: 1, backgroundColor: theme.color.background }}>
      {/* Fixed Header - always visible at top */}
      {showHeader && !activeRepeatableScreen && (
        <FormHeader
          formName={headerTitle}
          mode={interactionMode}
          leftAction={headerActions.leftAction}
          rightAction={headerActions.rightAction}
          secondaryRightAction={headerActions.secondaryRightAction}
          canSubmit={canPrimaryAction}
          showPrimaryActionsInViewMode={showPrimaryActionsInViewMode}
          onTitlePress={canOpenNavigationSheet ? sheet.open : undefined}
          issueCount={Array.isArray(navigationIssues) ? navigationIssues.length : 0}
        />
      )}
      {showHeader && !activeRepeatableScreen ? headerAccessory : null}

      {/* Form Content */}
      {activeRepeatableScreen ? renderRepeatableScreens(theme) : renderMainFormContent(theme)}
      <FormNavigationSheet
        visible={navigationSheetVisible}
        title={formName || headerTitle || 'Form navigation'}
        sections={navigationSections}
        issues={navigationIssues}
        validationEnabled={navigationValidationEnabled}
        activeSectionId={activeNavigationSectionId}
        onClose={sheet.close}
        onClosed={sheet.runPending}
        onSelectSection={(sectionId) => sheet.closeThen(() => onNavigateToSection?.(sectionId))}
        onSelectIssue={(issue) => sheet.closeThen(() => onSelectValidationIssue?.(issue))}
      />
    </View>
  );
}

/**
 * Opening and closing the navigation sheet. It opens once the keyboard has closed, and a section
 * or issue picked in it is navigated to after the sheet has gone: focusing a field while the
 * sheet still had the window's focus left the field under the keyboard.
 */
function useNavigationSheetActions(setVisible) {
  const pending = useRef(null);
  return useMemo(
    () => ({
      open: () => afterKeyboardCloses(() => setVisible(true)),
      close: () => {
        pending.current = null;
        setVisible(false);
      },
      closeThen: (action) => {
        pending.current = action;
        setVisible(false);
      },
      runPending: () => {
        const action = pending.current;
        pending.current = null;
        action?.();
      },
    }),
    [setVisible]
  );
}

function FormNavigationSheet({
  visible,
  title,
  sections = [],
  issues = [],
  validationEnabled = false,
  activeSectionId = null,
  onClose,
  onClosed,
  onSelectSection,
  onSelectIssue,
}) {
  const { theme } = useTheme();
  const hasSections = hasSectionNodes(sections);
  const hasIssues = Array.isArray(issues) && issues.length > 0;
  const [resolving, setResolving] = useState(false);
  const [recoveryError, setRecoveryError] = useState(null);
  const [activeTab, setActiveTab] = useState(hasSections ? 'sections' : 'issues');
  const [issueOffset, setIssueOffset] = useState(0);
  const issuePage = getValidationPage(issueOffset, issues.length);
  useEffect(() => setIssueOffset(issuePage.offset), [issuePage.offset]);

  useEffect(() => {
    if (!visible) {
      return;
    }

    if (!hasSections) {
      setActiveTab('issues');
      return;
    }

    if (hasSections && activeTab !== 'sections' && !validationEnabled && !hasIssues) {
      setActiveTab('sections');
    }
  }, [activeTab, hasIssues, hasSections, validationEnabled, visible]);

  const validationCount = hasIssues ? issues.length : 0;

  return (
    <BottomSheet
      visible={visible}
      onRequestClose={onClose}
      onClosed={onClosed}
      style={bottomSheetSurface(theme, '72%')}
    >
      <BottomSheetHeader title={title || 'Form navigation'} onDone={onClose} />
      <View
        style={{
          padding: 12,
          flexDirection: 'row',
          gap: 8,
          borderBottomWidth: 1,
          borderBottomColor: theme.color.border,
        }}
      >
        <Pressable
          onPress={() => setActiveTab('sections')}
          // Disabled without sections, like Issues before validation (review of 2026-11-17).
          disabled={!hasSections}
          accessibilityState={{ disabled: !hasSections }}
          style={({ pressed }) => ({
            opacity: hasSections ? 1 : 0.45,
            flex: 1,
            paddingVertical: 10,
            paddingHorizontal: 12,
            borderRadius: 999,
            borderWidth: 1,
            borderColor:
              activeTab === 'sections' ? theme.color.buttonBorder : theme.color.border,
            backgroundColor:
              activeTab === 'sections'
                ? theme.color.buttonBg
                : pressed
                  ? theme.color.cancelHoverBg
                  : theme.color.section,
          })}
        >
          <Text
            style={{
              color: activeTab === 'sections' ? theme.color.buttonFg : theme.color.foreground,
              textAlign: 'center',
              fontWeight: '600',
            }}
          >
            Sections
          </Text>
        </Pressable>
        <Pressable
          onPress={() => setActiveTab('issues')}
          // Until the form has been validated there is nothing to list (as on web, where the
          // Validation tab is disabled); tapping it also bounced back to Sections.
          disabled={!validationEnabled && !hasIssues}
          accessibilityState={{ disabled: !validationEnabled && !hasIssues }}
          style={({ pressed }) => ({
            opacity: !validationEnabled && !hasIssues ? 0.45 : 1,
            flex: 1,
            paddingVertical: 10,
            paddingHorizontal: 12,
            borderRadius: 999,
            borderWidth: 1,
            borderColor: activeTab === 'issues' ? theme.color.buttonBorder : theme.color.border,
            backgroundColor:
              activeTab === 'issues'
                ? theme.color.buttonBg
                : pressed
                  ? theme.color.cancelHoverBg
                  : theme.color.section,
          })}
        >
          <Text
            style={{
              color: activeTab === 'issues' ? theme.color.buttonFg : theme.color.foreground,
              textAlign: 'center',
              fontWeight: '600',
            }}
          >
            {`Issues${validationCount > 0 ? ` (${validationCount})` : ''}`}
          </Text>
        </Pressable>
      </View>
      <SheetScrollView
        contentContainerStyle={{
          padding: 16,
          paddingBottom: 28,
          gap: 10,
        }}
        keyboardShouldPersistTaps="handled"
      >
        {recoveryError ? (
          <Text accessibilityRole="alert" style={{ color: theme.color.error }}>
            {recoveryError}
          </Text>
        ) : null}
        {activeTab === 'issues' ? (
          validationEnabled ? (
            hasIssues ? (
              <View style={{ gap: 8 }}>
                {issues.slice(issuePage.offset, issuePage.end).map((issue) => (
                  <Pressable
                    key={issue.id}
                    disabled={resolving || (issue.hidden && !issue.resolve)}
                    onPress={async () => {
                      if (!issue.hidden) {
                        onSelectIssue?.(issue);
                        return;
                      }
                      setResolving(true);
                      setRecoveryError(null);
                      try {
                        await issue.resolve(issue.issue);
                      } catch (error) {
                        setRecoveryError(error.message || 'The value could not be resolved.');
                      } finally {
                        setResolving(false);
                      }
                    }}
                    style={({ pressed }) => ({
                      borderWidth: 1,
                      borderColor: theme.color.border,
                      borderRadius: theme.borderRadius.md ?? 10,
                      padding: 14,
                      backgroundColor: pressed
                        ? theme.color.cancelHoverBg
                        : theme.color.section,
                    })}
                  >
                    <Text
                      style={{
                        color: theme.color.foreground,
                        fontWeight: '600',
                        marginBottom: 4,
                      }}
                    >
                      {issue.label}
                    </Text>
                    <Text
                      style={{
                        color: theme.color.error,
                        marginBottom: issue.sectionLabel ? 6 : 0,
                      }}
                    >
                      {issue.message}
                    </Text>
                    {issue.hidden ? (
                      <Text style={{ color: theme.color.description }}>
                        This value is hidden. Make the field visible to correct it, or ask the
                        application to resolve it.
                        {issue.resolve ? ' Resolve hidden value.' : ''}
                      </Text>
                    ) : null}
                    {issue.sectionLabel ? (
                      <Text
                        style={{
                          color: theme.color.description,
                          fontSize: theme.fontSize.sm,
                        }}
                      >
                        {issue.sectionLabel}
                      </Text>
                    ) : null}
                  </Pressable>
                ))}
                {issuePage.hasPages ? (
                  <View
                    style={{
                      flexDirection: 'row',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 8,
                      paddingTop: 10,
                    }}
                  >
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel="Previous"
                      accessibilityState={{
                        disabled: !issuePage.hasPrevious,
                      }}
                      disabled={!issuePage.hasPrevious}
                      onPress={() => setIssueOffset(issuePage.offset - VALIDATION_PAGE_SIZE)}
                      style={({ pressed }) => ({
                        width: 44,
                        height: 44,
                        alignItems: 'center',
                        justifyContent: 'center',
                        borderWidth: 1,
                        borderColor: theme.color.border,
                        borderRadius: theme.borderRadius.md,
                        backgroundColor: pressed
                          ? theme.color.cancelHoverBg
                          : theme.color.section,
                        opacity: issuePage.hasPrevious ? 1 : 0.4,
                      })}
                    >
                      <Text
                        style={{
                          color: theme.color.foreground,
                          fontSize: 22,
                        }}
                      >
                        ‹
                      </Text>
                    </Pressable>
                    <Text
                      accessibilityLiveRegion="polite"
                      style={{
                        color: theme.color.foreground,
                        fontSize: theme.fontSize.sm,
                        flexShrink: 1,
                        textAlign: 'center',
                      }}
                    >
                      {issuePage.offset + 1}–{issuePage.end} of {issues.length}
                    </Text>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel="Next"
                      accessibilityState={{ disabled: !issuePage.hasNext }}
                      disabled={!issuePage.hasNext}
                      onPress={() => setIssueOffset(issuePage.offset + VALIDATION_PAGE_SIZE)}
                      style={({ pressed }) => ({
                        width: 44,
                        height: 44,
                        alignItems: 'center',
                        justifyContent: 'center',
                        borderWidth: 1,
                        borderColor: theme.color.border,
                        borderRadius: theme.borderRadius.md,
                        backgroundColor: pressed
                          ? theme.color.cancelHoverBg
                          : theme.color.section,
                        opacity: issuePage.hasNext ? 1 : 0.4,
                      })}
                    >
                      <Text
                        style={{
                          color: theme.color.foreground,
                          fontSize: 22,
                        }}
                      >
                        ›
                      </Text>
                    </Pressable>
                  </View>
                ) : null}
              </View>
            ) : (
              <Text style={{ color: theme.color.description }}>No validation issues.</Text>
            )
          ) : (
            <Text style={{ color: theme.color.description }}>
              Submit or validate the form to view validation issues.
            </Text>
          )
        ) : hasSections ? (
          <NavigationSectionTree
            sections={sections}
            activeSectionId={activeSectionId}
            onSelectSection={onSelectSection}
          />
        ) : (
          <Text style={{ color: theme.color.description }}>This form has no sections.</Text>
        )}
      </SheetScrollView>
    </BottomSheet>
  );
}

function NavigationSectionTree({ sections = [], activeSectionId = null, onSelectSection }) {
  const { theme } = useTheme();

  return (
    <View style={{ gap: 8 }}>
      {sections.map((section) => (
        <NavigationSectionNode
          key={section.id}
          node={section}
          level={0}
          activeSectionId={activeSectionId}
          onSelectSection={onSelectSection}
          theme={theme}
        />
      ))}
    </View>
  );
}

// How a building plan field presents its position and the source of its value: a tag after
// the label, and inside the control the inherited source or the reset button, as core words them
// in the plan's language (`presentation.fieldTag`, `fieldSource`, G35, 2026-12-15, as the web).
// "Shared wall" opens its note, as on the web (aligned 2026-12-15). A value the plan refused shows
// no source: the source is the plan's, not the typed value's.
function buildingPlanFieldPresentation(planField, readOnly, controller, presentation, refused) {
  if (!planField) return null;
  const labelTag = presentation.fieldTag(planField);
  const source = refused ? null : presentation.fieldSource(planField, { readOnly });
  if (!labelTag && !source) return null;
  return {
    labelTag,
    labelTagNote: presentation.fieldNote(planField),
    ...(source && {
      sourceMode: source.mode,
      sourceLabel: source.label,
      sourceDescription: source.description,
      onResetSource:
        source.mode === 'reset'
          ? () => controller.resetBuildingPlanProperty(planField.dataName)
          : null,
    }),
  };
}

function NavigationSectionNode({ node, level, activeSectionId, onSelectSection, theme }) {
  if (!node?.id) {
    return null;
  }

  const isActive = node.id === activeSectionId;
  const hasChildren = Array.isArray(node.children) && node.children.length > 0;

  return (
    <View style={{ gap: 8 }}>
      <Pressable
        onPress={() => onSelectSection?.(node.id)}
        accessibilityRole="button"
        accessibilityState={{ selected: isActive }}
        style={({ pressed }) => ({
          marginLeft: level * 14,
          minHeight: 48,
          paddingVertical: 10,
          paddingLeft: 18,
          paddingRight: 12,
          borderRadius: 10,
          borderWidth: 1,
          borderColor: isActive ? theme.color.borderStrong || theme.color.border : theme.color.border,
          backgroundColor: pressed
            ? theme.color.fillPress || theme.color.cancelHoverBg
            : isActive
              ? theme.color.background
              : theme.color.section,
          flexDirection: 'row',
          alignItems: 'center',
          gap: 8,
        })}
      >
        {isActive ? (
          // The current section: an inset accent bar, as on web.
          <View
            pointerEvents="none"
            style={{
              position: 'absolute',
              left: 6,
              top: 10,
              bottom: 10,
              width: 4,
              borderRadius: 2,
              backgroundColor: theme.color.primary,
            }}
          />
        ) : null}
        <Text
          style={{
            flex: 1,
            color: theme.color.foreground,
            fontWeight: isActive ? '700' : '500',
          }}
        >
          {node.label || 'Section'}
        </Text>
        {/* One chevron: opens separately. Two: also holds several entries. */}
        {node.type === 'RepeatableSection' || node.display === 'drilldown' ? (
          <View style={{ flexDirection: 'row' }}>
            <ChevronRight size={16} color={theme.color.icon} strokeWidth={2} />
            {node.type === 'RepeatableSection' ? (
              <View style={{ marginLeft: -9 }}>
                <ChevronRight size={16} color={theme.color.icon} strokeWidth={2} />
              </View>
            ) : null}
          </View>
        ) : null}
      </Pressable>
      {hasChildren ? (
        <View style={{ gap: 8 }}>
          {node.children.map((child) => (
            <NavigationSectionNode
              key={child.id}
              node={child}
              level={level + 1}
              activeSectionId={activeSectionId}
              onSelectSection={onSelectSection}
              theme={theme}
            />
          ))}
        </View>
      ) : null}
    </View>
  );
}

function RepeatableListScreen({
  screen,
  isActive,
  onBack,
  onEdit,
  onAdd,
  onRemove,
  getEntryTitle,
  readOnly,
  theme,
}) {
  const instances = screen.controller?.getInstances(screen.repeatableKey, screen.parentPath) || [];
  const label = screen.field?.label || 'Repeatable Section';
  const description = screen.field?.description || null;
  const addLabel = `+ ${getRepeatableAddLabel(screen.field)}`;
  // Android's back in a list of the plan's rows, as in their entries.
  useBackPress(isActive && Boolean(screen.controller?.buildingPlan), onBack);
  const leftAction = {
    id: 'back',
    label: 'Back',
    variant: 'back',
    onPress: onBack,
  };
  const rightAction = !readOnly
    ? {
        id: 'add-repeatable',
        label: addLabel,
        variant: 'primary',
        onPress: onAdd,
        icon: null,
      }
    : null;

  return (
    <View style={{ flex: 1, backgroundColor: theme.color.background }}>
      <FormHeader
        formName={label}
        mode={readOnly ? 'readonly' : 'edit'}
        leftAction={leftAction}
        rightAction={rightAction}
        showPrimaryActionsInViewMode={false}
      />
      <FormScrollView
        contentContainerStyle={{ paddingHorizontal: 16 }}
        style={{ backgroundColor: theme.color.background }}
      >
        <Text style={{ color: theme.color.description, marginBottom: 12 }}>
          {[`${instances.length} item${instances.length === 1 ? '' : 's'}`, description]
            .filter(Boolean)
            .join(' · ')}
        </Text>
        {/* Separate keys: Android kept the dashed border when this view was reused for the
            list after the first entry was saved. */}
        {instances.length === 0 ? (
          <View
            key="empty"
            style={{
              alignItems: 'center',
              gap: 6,
              paddingVertical: 24,
              paddingHorizontal: 16,
              borderWidth: 1.5,
              borderStyle: 'dashed',
              borderColor: theme.color.borderStrong || theme.color.inputBorder,
              borderRadius: theme.borderRadius.lg,
            }}
          >
            <List size={22} color={theme.color.description} strokeWidth={2} />
            <Text style={{ color: theme.color.foreground, fontWeight: theme.fontWeight.semibold }}>
              No entries yet
            </Text>
            {!readOnly ? (
              <>
                <Text style={{ color: theme.color.description, fontSize: theme.fontSize.sm }}>
                  Each entry you add appears here.
                </Text>
                {/* Secondary: the header keeps the primary Add. */}
                <Pressable
                  onPress={onAdd}
                  accessibilityRole="button"
                  style={({ pressed }) => ({
                    alignSelf: 'stretch',
                    marginTop: 8,
                    minHeight: theme.control?.height ?? 48,
                    alignItems: 'center',
                    justifyContent: 'center',
                    borderWidth: 1,
                    borderColor: theme.color.borderStrong || theme.color.inputBorder,
                    borderRadius: theme.borderRadius.md,
                    backgroundColor: pressed ? theme.color.fillPress : theme.color.inputBg,
                  })}
                >
                  <Text
                    style={{
                      color: theme.color.foreground,
                      fontSize: theme.fontSize.md,
                      fontWeight: theme.fontWeight.semibold,
                    }}
                  >
                    + Add the first entry
                  </Text>
                </Pressable>
              </>
            ) : null}
          </View>
        ) : (
          // One list: each row opens its entry; the trash button removes it after confirmation.
          // Named after its section, so assistive technology announces which list this is.
          <View
            key="entries"
            accessibilityRole="list"
            accessibilityLabel={label}
            style={{
              borderWidth: 1,
              borderStyle: 'solid',
              borderColor: theme.color.border,
              borderRadius: theme.borderRadius.lg,
              overflow: 'hidden',
              backgroundColor: theme.color.background,
            }}
          >
            {instances.map((instance, index) => {
              const title = getEntryTitle(screen.field, instance, index, screen.repeatableKey);
              const marked = instance.id === screen.markedId;
              return (
                <View
                  key={instance.id}
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    borderTopWidth: index === 0 ? 0 : 1,
                    borderTopColor: theme.color.border,
                    ...(marked ? { backgroundColor: theme.color.primarySoft } : null),
                  }}
                >
                  <Pressable
                    onPress={() => onEdit(instance.id)}
                    accessibilityRole="button"
                    accessibilityLabel={title}
                    accessibilityState={{ selected: marked }}
                    style={({ pressed }) => ({
                      flex: 1,
                      minHeight: 56,
                      flexDirection: 'row',
                      alignItems: 'center',
                      gap: 8,
                      paddingLeft: 14,
                      paddingRight: readOnly ? 12 : 4,
                      backgroundColor: pressed ? theme.color.fillPress : 'transparent',
                    })}
                  >
                    <Text
                      style={{
                        flex: 1,
                        fontWeight: theme.fontWeight.semibold,
                        color: theme.color.foreground,
                      }}
                      numberOfLines={2}
                    >
                      {title}
                    </Text>
                    <ChevronRight size={18} color={theme.color.description} strokeWidth={2} />
                  </Pressable>
                  {!readOnly && (
                    <Pressable
                      onPress={() => onRemove(instance.id)}
                      accessibilityRole="button"
                      accessibilityLabel={`Remove ${title}`}
                      style={({ pressed }) => ({
                        width: 44,
                        height: 44,
                        marginRight: 6,
                        alignItems: 'center',
                        justifyContent: 'center',
                        borderRadius: theme.borderRadius.md,
                        backgroundColor: pressed
                          ? theme.color.errorSoft || theme.color.cancelHoverBg
                          : 'transparent',
                      })}
                    >
                      <Trash2 size={18} color={theme.color.error} strokeWidth={2} />
                    </Pressable>
                  )}
                </View>
              );
            })}
          </View>
        )}
      </FormScrollView>
    </View>
  );
}

function RepeatableEditorScreen({
  screen,
  engineOptions,
  eventSession,
  diagnosticsActive,
  schema,
  isActive = true,
  onBack,
  onSave,
  onRemoveRow,
  submissionReporter,
  renderElements,
  labelPosition,
  labelWidthPercent,
  readOnly: parentReadOnly,
  initialMode = 'readonly',
  validateBeforeSave = true,
  keyboardScrollOffset,
  keyboardToolbar = true,
  theme,
  forceShowNavigationPanel = false,
}) {
  const [entryMode, setEntryMode] = useState(() =>
    screen.mode === 'create' || initialMode === 'edit' ? 'edit' : 'readonly'
  );
  const readOnly = parentReadOnly || entryMode === 'readonly';
  const enterEntryEditMode = useCallback(() => {
    if (!parentReadOnly) setEntryMode('edit');
  }, [parentReadOnly]);
  const [editorHighlight, highlightEditorField] = useFieldHighlightState();
  const editorScroll = useKeyboardAwareScroll({
    scrollOffset: keyboardScrollOffset,
    toolbar: keyboardToolbar,
    getFieldInputs: () => fieldInputRefs.current,
    getFieldContainer: (name) => fieldContainerRefs.current.get(name),
    isInputReadOnly: (name) => readOnlyInputNames.current.has(name),
  });
  const fieldContainerRefs = useRef(new Map());
  const fieldInputRefs = useRef(new Map());
  const readOnlyInputNames = useRef(new Set());
  const sectionContainerRefs = useRef(new Map());
  const initialInstance = useMemo(
    () =>
      cloneDeep(
        screen.initialInstance || screen.draft || createEmptyRepeatableInstance(screen.repInfo)
      ),
    [screen.screenId]
  );
  const baseValues = useMemo(() => cloneDeep(screen.parentValues || {}), [screen.screenId]);
  const { activeAlert, closeAlert, requestMessageBox, handleOperations } = useOperationAlertBridge(
    engineOptions?.onOperations
  );
  // A plan's row shows its plan (`plan-editor.jsx`). A question about the floor it shows docks as a
  // card under it (G34): the plan pans and zooms, the rest of the screen waits. The card's top on
  // screen says how much of the plan stays in sight.
  const planRow = screen.buildingPlan?.editor.resolveRow(screen.buildingPlan.path);
  const planQuestion =
    activeAlert?.focus && planRow && activeAlert.focus.floorId === planRow.floorId
      ? activeAlert
      : null;
  const waitingForQuestion = planQuestion ? { opacity: 0.42 } : null;
  const [planQuestionTop, setPlanQuestionTop] = useState(null);
  const planApi = useRef(null);
  // The fields of a floor or a room are pulled up over its plan: what looks for one waits for them.
  const withFields = useCallback((then) => {
    if (planApi.current) planApi.current.raise(then);
    else then();
  }, []);
  const effectiveEngineOptions = useMemo(
    () => ({
      ...(engineOptions || {}),
      onOperations: handleOperations,
      onMessageBox: requestMessageBox,
    }),
    [handleOperations, engineOptions, requestMessageBox]
  );
  const {
    values,
    visible,
    required,
    read_only,
    errors,
    setValue: setRawValue,
    setValues,
    engineReadyVersion,
    getEventBinding,
    submit,
    repeatable,
    repeatableMetadata,
    addRepeatableInstance,
    updateRepeatableInstance,
    removeRepeatableInstance,
    getRepeatableInstances,
    setRepeatableInstances,
    getRepeatableInstance,
    buildParentValues,
  } = useRepeatableInstanceEngine({
    schema,
    mode: readOnly ? 'readonly' : 'edit',
    repInfo: screen.repInfo,
    baseValues,
    initialInstance: initialInstance || createEmptyRepeatableInstance(screen.repInfo),
    options: effectiveEngineOptions,
    diagnosticInstancePath: screen.diagnosticInstancePath,
    diagnosticsActive,
  });
  const [planRevision, setPlanRevision] = useState(0);
  const [planIssues, setPlanIssues] = useState([]);
  // Typed values the plan refused, by field: their fields' errors, as on the web.
  const [planRefusals, setPlanRefusals] = useState(NO_PLAN_REFUSALS);
  const incomingPlanValues = useRef(null);
  const domainRevision = screen.buildingPlan?.editor.getState().revision;
  useEffect(() => {
    const context = screen.buildingPlan;
    if (context)
      context.editor
        .evaluate(context.evaluator, context.evaluationValues)
        .catch((error) => setPlanIssues([{ message: error.message }]));
  }, [domainRevision, screen.buildingPlan]);
  // The plan's values in the form: after each plan change, and after a plan question cancelled
  // (as on the web: Cancel puts a typed value back).
  const adoptPlanRow = useCallback(() => {
    const context = screen.buildingPlan;
    // A child added publishes too; browsing a readonly row is not a value write.
    if (!context || readOnly || !context.editor.hasEditor(context.scopeId)) return;
    const row = context.editor.getRow(context.path);
    if (!row) return;
    const own = pickOwnedValues(screen.repInfo?.fields, row.values);
    incomingPlanValues.current = JSON.stringify(own);
    setValues(own);
    for (const [key, rows] of Object.entries(row.repeatable || {}))
      setRepeatableInstances(key, rows, []);
  }, [screen.buildingPlan, screen.repInfo, setValues, setRepeatableInstances, readOnly]);
  useEffect(() => {
    const context = screen.buildingPlan;
    if (!context) return;
    return context.editor.subscribe(() => {
      setPlanRevision(context.editor.getRevision());
      setPlanIssues([]);
      // The plan's values replace the form's below, a refused one included.
      setPlanRefusals(NO_PLAN_REFUSALS);
      adoptPlanRow();
    });
  }, [screen.buildingPlan, adoptPlanRow]);
  useEffect(() => {
    const editor = screen.buildingPlan?.editor;
    if (readOnly) editor?.cancelUIRequests();
    return () => editor?.cancelUIRequests();
  }, [screen.buildingPlan?.editor, screen.buildingPlan?.scopeId, readOnly]);
  const pendingPlanCompletion = useRef(Promise.resolve());
  const pendingPlanValueChange = useRef(Promise.resolve());
  const completePlanRowRef = useRef(null);
  const cancelPlanBlur = useRef(false);
  const planDraft = useRef(null);
  planDraft.current = { initialInstance, repeatable, readOnly, engineReadyVersion };
  const completePlanRow = useCallback(
    (fieldName = null, finishAll = false) => {
      const context = screen.buildingPlan;
      if (!context) return Promise.resolve(null);
      const run = async () => {
        try {
          await pendingPlanValueChange.current;
          // Leaving a field also sends the fields' sheet down: the plan is worked out after it.
          if (!finishAll) await planApi.current?.still();
          const binding = getEventBinding();
          if (
            !binding ||
            !context.editor.hasEditor(context.scopeId) ||
            planDraft.current.readOnly ||
            !planDraft.current.engineReadyVersion
          )
            return null;
          const state = await binding.read();
          if (
            !binding.isCurrent() ||
            !context.editor.hasEditor(context.scopeId) ||
            planDraft.current.readOnly
          )
            return null;
          const row = {
            ...planDraft.current.initialInstance,
            ...state,
            repeatable: planDraft.current.repeatable,
          };
          const asked = context.editor.completeRow(context.scopeId, row, { fieldName, finishAll });
          const result = await settleBuildingPlanQuestions(
            context.editor,
            asked,
            requestMessageBox
          );
          // A plan question cancelled leaves the plan as it was: the form takes its values back.
          if (asked.status === 'pending' && result.status === 'unchanged') adoptPlanRow();
          if (!['draft', 'unchanged', 'invalid'].includes(result.status))
            setPlanIssues(result.issues);
          setPlanRefusals((current) => nextPlanRefusals(current, result));
          return result;
        } catch (error) {
          if (context.editor.hasEditor(context.scopeId) && !planDraft.current.readOnly)
            setPlanIssues([{ message: error.message }]);
          return { status: 'invalid', issues: [{ message: error.message }] };
        }
      };
      pendingPlanCompletion.current = pendingPlanCompletion.current.then(run, run);
      return pendingPlanCompletion.current;
    },
    [screen.buildingPlan, getEventBinding, requestMessageBox, adoptPlanRow]
  );
  completePlanRowRef.current = completePlanRow;
  useEffect(() => {
    completePlanRow();
  }, [values, repeatable, completePlanRow]);
  const titleDatasets = useMemo(() => buildTitleDatasetIndex(schema), [schema]);
  // A plan entry's header reads like its list row ("Upper floor 2": a floor's number with it).
  const entryTitle =
    (screen.buildingPlan &&
      buildingPlanRowTitle({
        metadata: [screen.buildingPlan.meta],
        repeatableKey: screen.repeatableKey,
        row: { values },
      })) ||
    resolveDatasetRowTitle(titleDatasets.byRepeatableKey.get(screen.repeatableKey), values) ||
    `${screen.field?.label || 'Entry'} ${(screen.instanceIndex ?? 0) + 1}`;
  const [submitCount, setSubmitCount] = useState(0);
  const [discardDialogVisible, setDiscardDialogVisible] = useState(false);
  useEffect(() => {
    if (!discardDialogVisible) cancelPlanBlur.current = false;
  }, [discardDialogVisible]);
  const initialSnapshotRef = useRef({
    values: initialInstance?.values || {},
    repeatable: initialInstance?.repeatable || {},
  });

  const initialTimestampSeedValues = useMemo(
    () => ({
      ...(initialInstance?.values || {}),
      created_at_client: initialInstance?.created_at_client ?? initialInstance?.created_at,
      updated_at_client: initialInstance?.updated_at_client ?? initialInstance?.updated_at,
      created_at_server: initialInstance?.created_at_server ?? null,
      updated_at_server: initialInstance?.updated_at_server ?? null,
    }),
    [initialInstance]
  );
  const { timestampsRef, touchUpdatedAt } = useRecordTimestamps({
    mode: readOnly ? 'readonly' : 'edit',
    initialValues: initialTimestampSeedValues,
    overrideValues: null,
    values,
  });

  const instanceId = initialInstance?.id ?? screen.instanceId;
  const nestedRepeatableParentPath = useMemo(() => [], []);
  const rowDispatchRef = useRef(null);
  const setValue = useCallback(
    (name, value) => {
      pendingPlanValueChange.current = Promise.resolve(
        rowDispatchRef.current?.lifecycle
          ? rowDispatchRef.current.change('change', name, { value }, () => setRawValue(name, value))
          : setRawValue(name, value)
      );
    },
    [setRawValue]
  );
  // "Reset to inheritance" on a plan row: the reset may ask which value applies (a shared wall
  // whose rooms disagree) and may be refused, like any plan edit (2026-11-16 web retest).
  const resetPlanProperty = useCallback(
    async (dataName) => {
      const context = screen.buildingPlan;
      if (!context || readOnly) return null;
      try {
        const row = context.editor.getRow(context.path);
        const result = await settleBuildingPlanQuestions(
          context.editor,
          context.editor.updateRow(context.scopeId, row, { resetProperties: [dataName] }),
          requestMessageBox
        );
        if (result.status !== 'applied') setPlanIssues(result.issues || []);
        return result;
      } catch (error) {
        setPlanIssues([{ message: error.message }]);
        return { status: 'invalid', issues: [{ message: error.message }] };
      }
    },
    [screen.buildingPlan, readOnly, requestMessageBox]
  );
  const controller = useMemo(
    () => ({
      buildingPlan: screen.buildingPlan,
      resetBuildingPlanProperty: resetPlanProperty,
      diagnosticInstancePath: screen.diagnosticInstancePath,
      canEdit: () => !readOnly,
      eventDispatch: (...args) => rowDispatchRef.current?.dispatch(...args),
      eventInteraction: (...args) => {
        const interaction = rowDispatchRef.current?.interaction(...args);
        if (args[0] === 'blur' && !cancelPlanBlur.current)
          Promise.resolve(interaction).then(
            () => completePlanRowRef.current?.(args[1]),
            () => {}
          );
      },
      // A choice's Other box left: the plan takes what was typed, as when a text field is left;
      // choices send no blur event, here as elsewhere (2026-12-12).
      finishTyping: screen.buildingPlan
        ? (name) => {
            if (!cancelPlanBlur.current) completePlanRowRef.current?.(name);
          }
        : null,
      repeatableMetadata,
      addInstance: addRepeatableInstance,
      updateInstance: updateRepeatableInstance,
      removeInstance: removeRepeatableInstance,
      getInstances: getRepeatableInstances,
      setInstances: setRepeatableInstances,
      getInstance: getRepeatableInstance,
      buildParentValues,
    }),
    [
      screen.diagnosticInstancePath,
      readOnly,
      resetPlanProperty,
      addRepeatableInstance,
      buildParentValues,
      getRepeatableInstance,
      getRepeatableInstances,
      removeRepeatableInstance,
      repeatableMetadata,
      setRepeatableInstances,
      updateRepeatableInstance,
    ]
  );
  const resolveNestedRepeatableKey = useCallback((field) => {
    if (!field) return null;
    if (field.key && typeof field.key === 'string' && field.key.trim().length > 0) {
      return field.key;
    }
    return field.data_name || null;
  }, []);
  const {
    sectionTree: editorSectionTree,
    sectionMetadata: editorSectionMetadata,
    fieldToSectionPath: editorFieldToSectionPath,
  } = useMemo(
    () =>
      buildSectionHierarchy(
        screen.repInfo?.field?.elements || [],
        resolveNestedRepeatableKey,
        (field) => {
          if (!field?.data_name) return field?.visible !== false;
          if (isBuildingPlanInternalCollection(screen.buildingPlan?.meta, field.data_name))
            return false;
          return Object.prototype.hasOwnProperty.call(visible || {}, field.data_name)
            ? visible[field.data_name] !== false
            : field.visible !== false;
        }
      ),
    [
      resolveNestedRepeatableKey,
      screen.repInfo?.field?.elements,
      visible,
      screen.buildingPlan?.meta,
    ]
  );
  const [activeDrilldownPath, setActiveDrilldownPath] = useState([]);
  const [navigationSheetVisible, setNavigationSheetVisible] = useState(false);
  const navigationSheet = useNavigationSheetActions(setNavigationSheetVisible);
  const activeDrilldownSectionId =
    activeDrilldownPath.length > 0 ? activeDrilldownPath[activeDrilldownPath.length - 1] : null;
  const activeDrilldownSectionInfo = activeDrilldownSectionId
    ? editorSectionMetadata[activeDrilldownSectionId]
    : null;
  useEffect(() => {
    if (
      activeDrilldownPath.length > 0 &&
      activeDrilldownPath.some((sectionId) => !editorSectionMetadata[sectionId])
    ) {
      setActiveDrilldownPath([]);
    }
  }, [activeDrilldownPath, editorSectionMetadata]);
  const validationFields = useMemo(
    () =>
      collectValidatableFields(screen.repInfo?.field?.elements || [], {
        includeRepeatableChildren: false,
      }),
    [screen.repInfo]
  );

  useEffect(() => {
    setSubmitCount(0);
    setDiscardDialogVisible(false);
    setNavigationSheetVisible(false);
    setActiveDrilldownPath([]);
    fieldContainerRefs.current.clear();
    fieldInputRefs.current.clear();
    sectionContainerRefs.current.clear();
    initialSnapshotRef.current = {
      values: cloneDeep(initialInstance?.values || {}),
      repeatable: cloneDeep(initialInstance?.repeatable || {}),
    };
  }, [initialInstance, screen.screenId]);

  // An existing row asks on Cancel only when its data changed, as on the web: a plan draft's
  // display state, the spelling of empty values and what only the engine writes don't count.
  const engineWritten = useMemo(
    () => engineWrittenNames(screen.repInfo?.field),
    [screen.repInfo?.field]
  );
  const hasEntryChanges = useMemo(() => {
    const snapshot = initialSnapshotRef.current;
    if (screen.mode === 'create')
      return !deepEqual(values, snapshot.values) || !deepEqual(repeatable, snapshot.repeatable);
    return !sameEntryData({ values, repeatable }, snapshot, { ignore: engineWritten });
  }, [engineWritten, repeatable, values, screen.mode]);

  const handleRepeatableFieldValueChange = useCallback(
    (fieldDef, nextValue, applyValue = setValue) => {
      if (!fieldDef?.data_name) {
        return;
      }

      applyValue(fieldDef.data_name, nextValue);
    },
    [setValue]
  );

  const registerFieldContainer = useCallback((fieldName, node) => {
    if (!fieldName) return;
    if (node) {
      fieldContainerRefs.current.set(fieldName, node);
      return;
    }
    fieldContainerRefs.current.delete(fieldName);
  }, []);

  const registerFieldInput = useCallback((fieldName, node, readOnly = false) => {
    if (!fieldName) return;
    if (node) {
      fieldInputRefs.current.set(fieldName, node);
      if (readOnly) readOnlyInputNames.current.add(fieldName);
      else readOnlyInputNames.current.delete(fieldName);
      return;
    }
    fieldInputRefs.current.delete(fieldName);
    readOnlyInputNames.current.delete(fieldName);
  }, []);

  const registerSectionContainer = useCallback((sectionId, node) => {
    if (!sectionId) return;
    if (node) {
      sectionContainerRefs.current.set(sectionId, node);
      return;
    }
    sectionContainerRefs.current.delete(sectionId);
  }, []);

  const focusFieldByName = useCallback(
    (fieldName) => {
      if (!fieldName) {
        return;
      }
      const input = fieldInputRefs.current.get(fieldName) || null;
      const container = fieldContainerRefs.current.get(fieldName) || null;
      if (!input && !container) {
        return;
      }
      editorScroll.focusField({ input, container });
      // Nothing to focus: the field is pointed out instead.
      if (typeof input?.focus !== 'function') highlightEditorField(fieldName);
    },
    [editorScroll, highlightEditorField]
  );

  const pushEditorDrilldownSection = useCallback(
    (sectionId) => {
      const section = editorSectionMetadata[sectionId];
      if (!section) return;
      setActiveDrilldownPath(section.drilldownPath);
    },
    [editorSectionMetadata]
  );

  const focusSectionById = useCallback(
    (sectionId) => {
      if (!sectionId) {
        return;
      }
      const target = sectionContainerRefs.current.get(sectionId) || null;
      if (target) {
        editorScroll.scrollToTarget(target);
      }
    },
    [editorScroll]
  );

  const popEditorDrilldownLevel = useCallback(() => {
    if (!activeDrilldownSectionId) {
      setActiveDrilldownPath([]);
      return;
    }
    const info = editorSectionMetadata[activeDrilldownSectionId];
    if (!info) {
      setActiveDrilldownPath([]);
      return;
    }
    setActiveDrilldownPath(info.drilldownPath.slice(0, -1));
  }, [activeDrilldownSectionId, editorSectionMetadata]);

  const navigateToEditorSection = useCallback(
    (sectionId) => {
      if (!sectionId) {
        return;
      }

      const sectionInfo = editorSectionMetadata?.[sectionId];
      if (!sectionInfo) {
        return;
      }

      const drilldownPath = Array.isArray(sectionInfo.drilldownPath)
        ? sectionInfo.drilldownPath
        : [];
      const opensDrilldown = drilldownPath[drilldownPath.length - 1] === sectionId;
      withFields(() => {
        if (opensDrilldown) {
          setActiveDrilldownPath(drilldownPath);
          return;
        }

        if (drilldownPath.length > 0) {
          setActiveDrilldownPath(drilldownPath);
          requestAnimationFrame(() => {
            requestAnimationFrame(() => {
              focusSectionById(sectionId);
            });
          });
          return;
        }

        requestAnimationFrame(() => {
          focusSectionById(sectionId);
        });
      });
    },
    [editorSectionMetadata, focusSectionById, withFields]
  );

  const navigateToValidationIssue = useCallback(
    (issue) => {
      if (!issue?.fieldName) {
        return;
      }
      withFields(() => {
        const sectionPath = editorFieldToSectionPath[issue.fieldName];
        if (Array.isArray(sectionPath) && sectionPath.length > 0) {
          const targetSectionId = sectionPath[sectionPath.length - 1];
          const sectionInfo = editorSectionMetadata[targetSectionId];
          if (sectionInfo) {
            setActiveDrilldownPath(sectionInfo.drilldownPath);
            requestAnimationFrame(() => {
              requestAnimationFrame(() => {
                focusFieldByName(issue.fieldName);
              });
            });
            return;
          }
        }
        requestAnimationFrame(() => {
          focusFieldByName(issue.fieldName);
        });
      });
    },
    [editorFieldToSectionPath, editorSectionMetadata, focusFieldByName, withFields]
  );

  useEffect(() => {
    if (screen.validationFocus?.fieldName) navigateToValidationIssue(screen.validationFocus);
  }, [screen.validationFocus, navigateToValidationIssue]);

  const buildEntryValidationSummary = useCallback(
    () =>
      buildValidationSummary(validationFields, {
        getValue: (field) => (field?.data_name ? values?.[field.data_name] : null),
        isVisible: (field) => !field?.data_name || visible?.[field.data_name] !== false,
        isRequired: (field) => Boolean(field?.data_name && required?.[field.data_name]),
        getError: (field) => (field?.data_name ? errors?.[field.data_name] : null),
      }),
    [errors, required, validationFields, values, visible]
  );
  const rowEvents = useManagedEventScope({
    session: eventSession,
    getBinding: getEventBinding,
    mode: readOnly ? 'readonly' : 'edit',
    recordKind: screen.mode === 'create' ? 'new' : 'existing',
    fieldKey: screen.repInfo?.field?.data_name,
    active: diagnosticsActive,
    data: repeatable,
    validate: (state) =>
      buildValidationSummary(validationFields, {
        getValue: (field) => state.values[field.data_name],
        isVisible: (field) => state.visible[field.data_name] !== false,
        isRequired: (field) => Boolean(state.required[field.data_name]),
        getError: (field) => state.errors[field.data_name],
      }),
    serialize: (state) => {
      const now = new Date().toISOString();
      touchUpdatedAt(now);
      const timestamps = buildSubmissionTimestampSnapshot(timestampsRef.current, now);
      return {
        payload: {
          ...(initialInstance || {}),
          id: instanceId,
          values: cloneDeep(state.values),
          repeatable: cloneDeep(repeatable),
          ...timestamps,
        },
      };
    },
  });
  rowDispatchRef.current = rowEvents;
  const cancelEntry = useCallback(async () => {
    cancelPlanBlur.current = true;
    screen.buildingPlan?.editor.cancelUIRequests();
    const result = await rowEvents.close(true);
    if (result.status === 'completed') {
      if (screen.buildingPlan) {
        const cancelled = screen.buildingPlan.editor.cancelRow(screen.buildingPlan.scopeId);
        if (cancelled.issues.length) {
          setPlanIssues(cancelled.issues);
          return;
        }
      }
      onBack();
    }
  }, [rowEvents.close, onBack]);

  const entryValidationSummary = useMemo(
    () => mergeCustomValidation(buildEntryValidationSummary(), rowEvents.findings),
    [buildEntryValidationSummary, rowEvents.findings]
  );
  const showEntryValidationList = submitCount > 0 && entryValidationSummary?.hasErrors;
  const entryPresentation = useBuildingPlanPresentation();
  const entryNavigationIssues = useMemo(
    () =>
      buildNavigationIssues(
        entryValidationSummary,
        editorSectionMetadata,
        editorFieldToSectionPath,
        undefined,
        undefined,
        entryPresentation.field
      ),
    [editorFieldToSectionPath, editorSectionMetadata, entryValidationSummary, entryPresentation]
  );
  // What the plan holds against the entry comes first, once Save was tried.
  const tried = submitCount > 0;
  const entryPlanIssues = useMemo(
    () =>
      tried
        ? planEntryIssues({
            problems: floorEntryProblems(screen.buildingPlan, entryPresentation),
            refusals: planRefusals,
            fields: validationFields,
            presentField: entryPresentation.field,
          })
        : [],
    [tried, screen.buildingPlan, planRevision, planRefusals, validationFields, entryPresentation]
  );
  const shownEntryIssues = [
    ...entryPlanIssues,
    ...(showEntryValidationList ? entryNavigationIssues : []),
  ];
  // Always available, as on the root (see rootNavigationPanelAvailable).
  const canOpenNavigationSheet = true;

  const handleSave = async () => {
    if (readOnly) return;
    await pendingPlanCompletion.current;
    const completed = await completePlanRow(null, true);
    if (completed && !['applied', 'unchanged'].includes(completed.status)) {
      // A value the form rejects ('invalid') or the plan refused ('conflict'): its field says why.
      if (!['invalid', 'conflict'].includes(completed.status)) return;
      setSubmitCount((count) => count + 1);
      submissionReporter.blocked('Row save');
      const refused = completed.refusedFields?.[0]?.dataName;
      navigateToValidationIssue(
        refused ? { fieldName: refused } : getFirstValidationIssue(entryValidationSummary)
      );
      return;
    }
    // Problems to fix in the plan keep a floor's entry open; read after its values.
    if (floorEntryProblems(screen.buildingPlan, entryPresentation).length) {
      setSubmitCount((count) => count + 1);
      submissionReporter.blocked('Row save');
      afterKeyboardCloses(() => planApi.current?.showIssues());
      return;
    }
    if (rowEvents.record || rowEvents.lifecycle) {
      setSubmitCount((count) => count + 1);
      const closeTarget = rowEvents.captureClose();
      let stage = 'preparation';
      try {
        const prepared = await rowEvents.prepare('submit');
        submissionReporter.result('Row save', stage, prepared);
        if (prepared.eligible) {
          stage = 'row acceptance';
          await onSave(screen, prepared.payload, closeTarget);
        } else if (prepared.validationSummary?.hasErrors) {
          navigateToValidationIssue(getFirstValidationIssue(prepared.validationSummary));
        }
      } catch (error) {
        submissionReporter.failure('Row save', stage, error);
      }
      return;
    }
    if (validateBeforeSave) {
      setSubmitCount((count) => count + 1);
      const validationSummary = entryValidationSummary;
      if (validationSummary.hasErrors) {
        submissionReporter.blocked('Row save');
        navigateToValidationIssue(getFirstValidationIssue(validationSummary));
        return;
      }
    }
    const savedAt = new Date().toISOString();
    touchUpdatedAt(savedAt);
    const timestampSnapshot = buildSubmissionTimestampSnapshot(timestampsRef.current, savedAt);
    const payload = {
      ...(initialInstance || {}),
      id: instanceId,
      values: cloneDeep(submit()),
      repeatable: cloneDeep(repeatable),
      ...timestampSnapshot,
    };
    onSave(screen, payload);
  };
  const handleCancelRequest = useCallback(() => {
    if (activeDrilldownPath.length > 0) {
      popEditorDrilldownLevel();
      return;
    }
    if (!hasEntryChanges) {
      cancelEntry();
      return;
    }
    setDiscardDialogVisible(true);
  }, [activeDrilldownPath.length, hasEntryChanges, cancelEntry, popEditorDrilldownLevel]);

  // Android's back in a plan's entry: one step back on the plan first (what is typed, the fields
  // over it, the tool, what is selected), then Cancel. A question's card has its own.
  useBackPress(isActive && Boolean(screen.buildingPlan), () => {
    if (activeDrilldownPath.length > 0 || !planApi.current?.back()) handleCancelRequest();
  });

  // A row of the plan from its index path, as the list that holds it opens and removes it.
  const planRowAt = (indexPath) => {
    let row = screen.buildingPlan.editor.getRecord();
    const path = indexPath.map((part) => {
      row = row?.repeatable?.[part.key]?.[part.index];
      return { key: part.key, id: row?.id };
    });
    if (!row) return null;
    const local = path.slice(screen.buildingPlan.path.length);
    const info = local.length && repeatableMetadata.byPreferredKey?.get(local.at(-1).key);
    if (!info) return null;
    return {
      row,
      path,
      list: {
        field: info.field,
        controller,
        parentPath: local.slice(0, -1),
        repeatableKey: info.preferredKey,
        repInfo: info,
      },
    };
  };
  // The next entry towards a row, which opens the rest (`use-way-to-row.js`); answers its path.
  const openPlanRow = (
    indexPath,
    { raised = false, fieldName = null, onFront = false } = {}
  ) => {
    const { path, focusPath, focusIssue } = screen.buildingPlan;
    const wanted = planRowAt(indexPath);
    const step = wanted && nextEntryStep(path, wanted.path);
    if (!step) return null;
    const nextPath = indexPath.slice(0, step.depth + 1);
    const target = planRowAt(nextPath);
    // Opened for a validation issue: the last row focuses the issue's field.
    const forIssue = focusIssue && JSON.stringify(indexPath) === JSON.stringify(focusPath);
    const issue = fieldName ? { fieldName } : forIssue ? focusIssue : null;
    const { nodeKey } = planRow.node;
    screen.openBuildingPlanRow(
      {
        ...target.list,
        instanceId: target.row.id,
        mode: 'edit',
        draft: target.row,
        buildingPlanOnFront: onFront,
        ...(step.more
          ? { buildingPlanFocusPath: indexPath, buildingPlanFocusIssue: issue }
          : { planRaised: raised, ...(issue ? { validationFocus: issue } : {}) }),
      },
      // A floor's and a room's plan stands for their lists; a wall's doors have theirs.
      { overList: nodeKey !== 'floors' && nodeKey !== 'rooms' }
    );
    return nextPath;
  };
  const removePlanRow = (indexPath) => {
    const target = planRowAt(indexPath);
    if (target) onRemoveRow?.(target.list, target.row.id);
  };

  const leftAction =
    activeDrilldownPath.length > 0
      ? {
          id: 'back',
          label: 'Back',
          variant: 'back',
          onPress: popEditorDrilldownLevel,
        }
      : {
          id: 'cancel',
          label: 'Cancel',
          variant: 'cancel',
          onPressIn: () => {
            cancelPlanBlur.current = true;
          },
          onPress: handleCancelRequest,
        };
  const rightAction =
    readOnly && !parentReadOnly
      ? {
          id: 'enter-entry-edit-mode',
          label: 'Edit',
          variant: 'edit',
          onPress: enterEntryEditMode,
        }
      : !readOnly && activeDrilldownPath.length === 0
        ? {
            id: 'save',
            label: 'Save',
            variant: 'primary',
            onPress: handleSave,
          }
        : null;
  const headerTitle = activeDrilldownSectionInfo?.label || entryTitle;
  const renderOptions = {
    state: {
      values,
      visible,
      required,
      read_only,
      errors: withPlanRefusals(errors, planRefusals),
      refused: planRefusals,
    },
    setValue,
    readOnly,
    submitCount,
    controller,
    parentPath: nestedRepeatableParentPath,
    onFieldFocus: editorScroll.onFieldFocus,
    registerFieldContainer,
    registerFieldInput,
    registerSectionContainer,
    theme,
    onFieldChange: handleRepeatableFieldValueChange,
    activeDrilldownPath,
    sectionMetadata: editorSectionMetadata,
    onDrilldownNavigate: pushEditorDrilldownSection,
    parentSectionPath: [],
  };
  const activeSectionBody = renderActiveDrilldownSectionBody({
    sectionInfo: activeDrilldownSectionInfo,
    renderElements,
    renderOptions,
    registerSectionContainer,
    theme,
  });

  // `sheet`: the plan's, whose handle stands over them.
  const renderFields = (sheet = null) => {
    const list = {
      keyboard: editorScroll,
      style: { backgroundColor: theme.color.background },
      scrollEnabled: !planQuestion,
    };
    const fields = (
      <View style={{ flexGrow: 1 }}>
        {activeSectionBody || renderElements(screen.repInfo?.field?.elements || [], renderOptions)}
      </View>
    );
    return sheet ? (
      <SheetList {...list} sheet={sheet} contentContainerStyle={{ paddingTop: 4 }}>
        {fields}
      </SheetList>
    ) : (
      <KeyboardFormScrollView {...list} contentContainerStyle={{ padding: 16 }}>
        {fields}
      </KeyboardFormScrollView>
    );
  };

  return (
    <View style={{ flex: 1, backgroundColor: theme.color.background }}>
      <View pointerEvents={planQuestion ? 'none' : 'auto'} style={waitingForQuestion}>
        <FormHeader
          formName={headerTitle}
          mode={readOnly ? 'readonly' : 'edit'}
          leftAction={leftAction}
          rightAction={rightAction}
          showPrimaryActionsInViewMode={false}
          onTitlePress={canOpenNavigationSheet ? navigationSheet.open : undefined}
          issueCount={shownEntryIssues.length}
        />
      </View>
      <FieldHighlightProvider value={editorHighlight}>
        {screen.buildingPlan ? (
          <PlanEditor
            api={planApi}
            keyboard={editorScroll}
            context={screen.buildingPlan}
            row={planRow}
            readOnly={readOnly}
            active={isActive}
            startsRaised={
              screen.mode === 'create' || screen.planRaised || Boolean(screen.validationFocus)
            }
            question={planQuestion}
            questionTop={planQuestion ? planQuestionTop : null}
            issues={planIssues}
            refusedInField={Object.keys(planRefusals).some(Boolean)}
            onMessageBox={requestMessageBox}
            onOpenRow={openPlanRow}
            onFocusField={(fieldName) => navigateToValidationIssue({ fieldName })}
            onRemoveRow={removePlanRow}
            renderFields={renderFields}
            // Pulled up again, they start from their first page.
            onLowered={() => setActiveDrilldownPath([])}
          />
        ) : (
          renderFields()
        )}
      </FieldHighlightProvider>
      <FormNavigationSheet
        visible={navigationSheetVisible}
        title={screen.field?.label || 'Entry navigation'}
        sections={editorSectionTree}
        issues={shownEntryIssues}
        validationEnabled={submitCount > 0}
        activeSectionId={activeDrilldownSectionId}
        onClose={navigationSheet.close}
        onClosed={navigationSheet.runPending}
        onSelectSection={(sectionId) =>
          navigationSheet.closeThen(() => navigateToEditorSection(sectionId))
        }
        onSelectIssue={(issue) =>
          navigationSheet.closeThen(() =>
            issue.planPath
              ? planApi.current?.showRow(issue.planPath)
              : navigateToValidationIssue(issue)
          )
        }
      />
      {planQuestion && (
        <PlanQuestionSheet alert={planQuestion} onClose={closeAlert} onTop={setPlanQuestionTop} />
      )}
      <OperationAlertDialog
        visible={Boolean(activeAlert) && !planQuestion}
        alert={activeAlert}
        onClose={closeAlert}
      />
      <RepeatableDiscardDialog
        visible={discardDialogVisible}
        onKeepEditing={() => setDiscardDialogVisible(false)}
        onDiscard={() => {
          setDiscardDialogVisible(false);
          cancelEntry();
        }}
      />
    </View>
  );
}

function RepeatableDiscardDialog({ visible, onKeepEditing, onDiscard }) {
  return (
    <ConfirmDialog
      visible={visible}
      title="Discard changes?"
      message="You have unsaved changes in this entry that will be lost."
      cancelLabel="Keep editing"
      confirmLabel="Discard"
      onCancel={onKeepEditing}
      onConfirm={onDiscard}
    />
  );
}

function RepeatableRemoveDialog({ visible, entryTitle, warning, onCancel, onConfirm }) {
  return (
    <ConfirmDialog
      visible={visible}
      title="Remove this entry?"
      detail={entryTitle}
      message={warning ? `${warning}\n\nThis cannot be undone.` : 'This cannot be undone.'}
      confirmLabel="Remove"
      confirmIcon={Trash2}
      onCancel={onCancel}
      onConfirm={onConfirm}
    />
  );
}

function OperationAlertDialog({ visible, alert, onClose }) {
  const [input, setInput] = useState('');
  useEffect(() => setInput(''), [alert?.id]);
  const { theme } = useTheme();
  const title =
    typeof alert?.title === 'string' && alert.title.trim().length > 0
      ? alert.title.trim()
      : 'Notice';
  const message =
    typeof alert?.message === 'string' && alert.message.trim().length > 0
      ? alert.message.trim()
      : null;

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onClose}
      statusBarTranslucent
    >
      <Pressable
        style={{
          flex: 1,
          backgroundColor: 'rgba(0, 0, 0, 0.35)',
          justifyContent: 'center',
          padding: 24,
        }}
        onPress={onClose}
      >
        <Pressable
          onPress={(event) => event.stopPropagation()}
          style={{
            backgroundColor: theme.color.background,
            borderRadius: theme.borderRadius.lg ?? 12,
            padding: 20,
          }}
        >
          <View style={{ marginBottom: 16 }}>
            <Text
              style={{
                color: theme.color.foreground,
                fontWeight: theme.fontWeight.bold,
                fontSize: theme.fontSize.lg,
                marginBottom: message ? 8 : 0,
              }}
            >
              {title}
            </Text>
            {message ? <Text style={{ color: theme.color.description }}>{message}</Text> : null}
          </View>
          {alert?.input && (
            <ControlTextInput
              accessibilityLabel={alert.placeholder || 'Response'}
              placeholder={alert.placeholder}
              value={input}
              onChangeText={setInput}
              style={{ marginBottom: 16 }}
            />
          )}
          <AlertButtons
            buttons={alert?.buttons}
            onPress={(button) =>
              onClose(alert?.resolve ? { value: button.id, input } : undefined)
            }
          />
        </Pressable>
      </Pressable>
    </Modal>
  );
}

function RecordReviewBoundary({ children, state, schema, snapshot, messages, pending, issues }) {
  return (
    <View style={{ flex: 1 }}>
      {issues?.length ? (
        <Text accessibilityRole="alert">{buildingPlanIssueMessages(issues).join('\n')}</Text>
      ) : null}
      {pending ? (
        <Text accessibilityRole="alert">{messages?.pending || submissionMessages.pending}</Text>
      ) : null}
      <SubmissionReview state={state} schema={schema} snapshot={snapshot} messages={messages} />
      {children}
    </View>
  );
}
export function FormRenderer({ locale = 'en', ...props }) {
  return (
    <BuildingPlanPresentationProvider schema={props.schema} locale={locale}>
      <RecordCoordinatorProvider {...props}>
        <PlanLayersProvider>
          <FormRendererContent {...props} />
        </PlanLayersProvider>
      </RecordCoordinatorProvider>
    </BuildingPlanPresentationProvider>
  );
}
