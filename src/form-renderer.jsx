import {
  BuildingPlanPresentationProvider,
  BuildingPlanFieldLabel,
  useBuildingPlanPresentation,
} from './building-plan/presentation.jsx';
import { settleBuildingPlanQuestions } from 'form0-core';
import { createSubmissionReporter } from './utils/submission-diagnostics.js';
import { createInstancePathLabeler } from './utils/submission-presentation.js';
import {
  RecordCoordinatorProvider,
  RecordCoordinatorContext,
  consumeAppliedRecordTree,
} from './record-context.jsx';
import { useSubmissionReview } from './use-submission-review.js';
import { useValidationNavigation } from './use-validation-navigation.js';
import { getValidationPage, VALIDATION_PAGE_SIZE } from './utils/validation-pagination.js';
import { SubmissionReview, submissionMessages } from './submission-review.jsx';
import { useContext } from 'react';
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
  KeyboardAvoidingView,
  Platform,
  Keyboard,
  UIManager,
  findNodeHandle,
  useWindowDimensions,
  Alert,
  Modal,
} from 'react-native';
import {
  buildRepeatableInfo,
  cloneDeep,
  createEmptyRepeatableInstance,
} from './utils/repeatable-manager.js';
import { useRepeatableInstanceEngine } from './use-repeatable-instance.js';
import { FormHeader } from './form-header.jsx';
import { ThemeProvider, useTheme } from './theme-context.jsx';
import { ImageResolverProvider } from './image-resolver-context.jsx';
import { MediaPickerProvider } from './media-picker-context.jsx';
import { ChevronRight } from 'lucide-react-native';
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
  resolveBuildingPlanRow,
  createRecordEvaluator,
  generateUuidV7,
  isBuildingPlanInternalCollection,
  buildingPlanIssueFocus,
  buildingPlanRowTitle,
} from 'form0-core';
import { BuildingPlanCanvas } from './building-plan/canvas.jsx';
import { ControlTextInput } from './control-input.jsx';
import { pickOwnedValues } from './utils/value-updates.js';

const SECTION_TYPES = new Set(['Section', 'BuildingPlanSection']);
const SECTION_LIKE_TYPES = new Set(['Section', 'RepeatableSection', 'BuildingPlanSection']);
const REPEATABLE_TYPE = 'RepeatableSection';
const KEYBOARD_BEHAVIOR = Platform.OS === 'ios' ? 'padding' : 'height';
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

const KeyboardFormScrollView = React.forwardRef(function KeyboardFormScrollView(
  { children, contentContainerStyle, style, ...props },
  ref
) {
  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={KEYBOARD_BEHAVIOR}>
      <FormScrollView
        ref={ref}
        contentContainerStyle={contentContainerStyle}
        style={style}
        {...props}
      >
        {children}
      </FormScrollView>
    </KeyboardAvoidingView>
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

function useKeyboardAwareScroll({ scrollOffset = DEFAULT_SCROLL_OFFSET } = {}) {
  const scrollRef = useRef(null);
  const scrollYRef = useRef(0);
  const keyboardHeightRef = useRef(0);
  const pendingTargetRef = useRef(null);
  const lastScrollRef = useRef({ target: null, keyboardHeight: 0 });
  const scrollLayoutRef = useRef({ y: 0, height: 0 });
  const { height: windowHeight } = useWindowDimensions();

  const updateScrollLayout = useCallback((callback) => {
    const nodeHandle = findNodeHandle(scrollRef.current);
    if (!nodeHandle) {
      if (typeof callback === 'function') callback();
      return;
    }
    UIManager.measureInWindow(nodeHandle, (x, y, width, height) => {
      scrollLayoutRef.current = { y, height };
      if (typeof callback === 'function') callback();
    });
  }, []);

  const scrollToTarget = useCallback(
    (target) => {
      if (!target || !scrollRef.current) return;
      const nodeHandle = typeof target === 'number' ? target : findNodeHandle(target);
      if (!nodeHandle) return;
      UIManager.measureInWindow(nodeHandle, (x, y, width, height) => {
        const keyboardHeight = keyboardHeightRef.current || 0;
        const scrollLayout = scrollLayoutRef.current;
        const containerBottom = scrollLayout?.height
          ? scrollLayout.y + scrollLayout.height
          : windowHeight;
        const layoutBottomGap = Math.max(0, windowHeight - containerBottom);
        const effectiveKeyboardHeight = Math.max(0, keyboardHeight - layoutBottomGap);
        const visibleBottom = containerBottom - effectiveKeyboardHeight - scrollOffset;
        const elementBottom = y + height + scrollOffset;
        if (elementBottom <= visibleBottom) return;
        const delta = elementBottom - visibleBottom;
        scrollRef.current?.scrollTo?.({
          y: Math.max(0, scrollYRef.current + delta),
          animated: true,
        });
      });
    },
    [scrollOffset, windowHeight]
  );

  useEffect(() => {
    const handleKeyboardShow = (event) => {
      keyboardHeightRef.current = event?.endCoordinates?.height ?? 0;
      updateScrollLayout(() => {
        if (!pendingTargetRef.current) return;
        const signature = {
          target: pendingTargetRef.current,
          keyboardHeight: keyboardHeightRef.current,
        };
        if (
          lastScrollRef.current.target === signature.target &&
          lastScrollRef.current.keyboardHeight === signature.keyboardHeight
        ) {
          return;
        }
        lastScrollRef.current = signature;
        scrollToTarget(pendingTargetRef.current);
      });
    };
    const showSub =
      Platform.OS === 'ios'
        ? Keyboard.addListener('keyboardWillShow', handleKeyboardShow)
        : Keyboard.addListener('keyboardDidShow', handleKeyboardShow);
    const changeSub =
      Platform.OS === 'ios'
        ? Keyboard.addListener('keyboardWillChangeFrame', handleKeyboardShow)
        : null;
    const hideSub = Keyboard.addListener('keyboardDidHide', () => {
      keyboardHeightRef.current = 0;
    });
    return () => {
      showSub.remove();
      changeSub?.remove?.();
      hideSub.remove();
    };
  }, [scrollToTarget]);

  const handleScroll = useCallback((event) => {
    const offsetY = event?.nativeEvent?.contentOffset?.y;
    if (typeof offsetY === 'number') {
      scrollYRef.current = offsetY;
    }
  }, []);

  const handleFieldFocus = useCallback(
    (event) => {
      const target = event?.target ?? event?.nativeEvent?.target;
      if (!target) return;
      pendingTargetRef.current = target;
      lastScrollRef.current = { target: null, keyboardHeight: 0 };
      if (keyboardHeightRef.current > 0) {
        updateScrollLayout(() => {
          requestAnimationFrame(() => scrollToTarget(target));
        });
      }
    },
    [scrollToTarget, updateScrollLayout]
  );

  return {
    scrollRef,
    onScroll: handleScroll,
    onFieldFocus: handleFieldFocus,
    onLayout: updateScrollLayout,
    scrollToTarget,
  };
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

/** `presentField` shows plan fields as the canvas does ("Height [m]"). */
function buildNavigationIssues(
  summary,
  sectionMetadata = {},
  fieldToSectionPath = {},
  pathLabeler,
  resolveHiddenValue,
  presentField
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

  return issues.map((issue, index) => {
    const fieldName = issue?.fieldName || issue?.field?.data_name || null;
    const sectionPath = fieldName ? fieldToSectionPath?.[fieldName] : null;
    const sectionId =
      Array.isArray(sectionPath) && sectionPath.length > 0
        ? sectionPath[sectionPath.length - 1]
        : null;
    const sectionLabel = sectionId ? sectionMetadata?.[sectionId]?.label || sectionId : null;

    return {
      id: `${fieldName || 'issue'}-${index}`,
      fieldName,
      hidden: issue?.hidden === true,
      resolve: resolveHiddenValue,
      label:
        (issue?.field && presentField ? presentField(issue.field)?.label : issue?.field?.label) ||
        fieldName ||
        `Issue ${index + 1}`,
      message: issue?.message || issue?.errorMessage || 'Validation issue',
      instancePath: issue?.instancePath || [],
      sectionId,
      sectionLabel:
        [pathLabeler?.(issue.instancePath || []), sectionLabel].filter(Boolean).join(' / ') || null,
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
    cancelScheduledUpdate();
    const next = deriveInitialTimestamps(initialValues, overrideValues, mode);
    setTimestamps((previous) => (areTimestampValuesEqual(previous, next) ? previous : next));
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
  overrideValues,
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
  engineOptions,
  // BuildingPlan geometry engine: the derived core when true (under test until the switch).
  buildingPlanDerivedCommands = false,
}) {
  // Automatic names of new plan rows (Room 1, Door 1) follow the renderer's language.
  const buildingPlanPresentation = useBuildingPlanPresentation();
  const buildingPlanLocale = buildingPlanPresentation.locale;
  const mainScroll = useKeyboardAwareScroll({
    scrollOffset: keyboardScrollOffset,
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
  // Interaction mode changes retain the same editor and lifecycle session.
  const normalizedInitialMode = modeProp === 'readonly' ? 'readonly' : 'edit';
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
  const [pendingRepeatableRemoval, setPendingRepeatableRemoval] = useState(null);
  const repeatableScreenIdRef = useRef(0);
  const repeatableStateRef = useRef(appliedRepeatableSeed);
  const valuesRef = useRef(values);
  const fieldContainerRefs = useRef(new Map());
  const fieldInputRefs = useRef(new Map());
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

  // Sync interaction mode when prop changes
  useEffect(() => {
    const nextMode = modeProp === 'readonly' ? 'readonly' : 'edit';
    setInteractionMode(nextMode);
  }, [modeProp]);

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

  const registerRootFieldInput = useCallback((fieldName, node) => {
    if (!fieldName) return;
    if (node) {
      fieldInputRefs.current.set(fieldName, node);
      return;
    }
    fieldInputRefs.current.delete(fieldName);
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
      const target = input || container;
      if (!target) {
        return;
      }
      mainScroll.scrollToTarget(target);
      if (typeof input?.focus === 'function') {
        requestAnimationFrame(() => {
          input.focus();
        });
      }
    },
    [mainScroll]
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
        buildingPlanPresentation.field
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
    ]
  );
  const keepRootValidationNavigation = useValidationNavigation(
    submitCount,
    rootValidationSummary?.hasErrors
  );
  const rootNavigationPanelAvailable =
    forceShowNavigationPanel || hasSectionNodes(sectionTree) || keepRootValidationNavigation;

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

  const openRepeatableList = useCallback(
    ({ field, controller, parentPath }) => {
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
      });
    },
    [pushRepeatableScreen, resolveRepeatableInfo]
  );

  const diagnosticSeedSignature = JSON.stringify([
    appliedRendererInitialValues || {},
    initialSnapshotRepeatable || {},
  ]);
  const diagnosticGeneration = useMemo(() => ({}), [finalSchema, diagnosticSeedSignature]);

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
            derivedCommands: buildingPlanDerivedCommands,
            locale: buildingPlanLocale,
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
          derivedCommands: buildingPlanDerivedCommands,
          evaluator:
            controller.buildingPlan?.evaluator ||
            createRecordEvaluator({
              schema: finalSchema,
              ...engineOptions,
              diagnostics: { console: false },
            }),
          evaluationValues: controller.buildingPlan?.evaluationValues || frozenParentValues,
          focusPath: buildingPlanFocusPath,
          focusIssue: buildingPlanFocusIssue,
        };
      }

      pushRepeatableScreen({
        type: 'edit',
        buildingPlan,
        openBuildingPlanRow: (config) => openRepeatableEditor(config),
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
      pushRepeatableScreen,
      diagnosticGeneration,
      finalSchema,
      buildingPlanDerivedCommands,
      buildingPlanLocale,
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
          <View
            key={field.key || dataName}
            ref={
              dataName && typeof registerFieldContainer === 'function'
                ? (node) => registerFieldContainer(dataName, node)
                : undefined
            }
          >
            <FieldRenderer
              {...buildingPlanFieldPresentation(planField, fieldReadOnly, controller)}
              field={field}
              value={fieldValue}
              readOnly={fieldReadOnly}
              required={fieldRequired}
              error={fieldError}
              labelPosition={labelPosition}
              labelWidthPercent={labelWidthPercent}
              onFocus={onFieldFocus}
              eventInteractions={controller?.eventInteraction}
              inputRef={
                dataName && typeof registerFieldInput === 'function'
                  ? (node) => registerFieldInput(dataName, node)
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
          </View>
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

  const getRepeatableEntryTitle = useCallback(
    (field, instance, index) => {
      const descriptor = titleDatasets.byRepeatableKey.get(field?.key || field?.data_name);
      return (
        resolveDatasetRowTitle(descriptor, instance?.values || {}) ||
        `${field?.label || 'Entry'} ${index + 1}`
      );
    },
    [titleDatasets]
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
        payload = {
          ...resolveBuildingPlanRow(editor.getRecord(), path),
          ...payload,
          values: resolveBuildingPlanRow(editor.getRecord(), path).values,
          repeatable: resolveBuildingPlanRow(editor.getRecord(), path).repeatable,
        };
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
            derivedCommands: buildingPlanDerivedCommands,
            locale: buildingPlanLocale,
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
          warning: preview.issues.map((issue) => issue.message).join(' '),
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
        entryTitle:
          getRepeatableEntryTitle(screen.field, instance, Math.max(index, 0)) +
          (buildingPlanRemoval?.warning ? '\n\n' + buildingPlanRemoval.warning : ''),
      });
    },
    [getRepeatableEntryTitle, buildingPlanDerivedCommands, buildingPlanLocale]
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
        Alert.alert('Cannot remove entry', result.issues.map((issue) => issue.message).join(' '));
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
        ref={mainScroll.scrollRef}
        onScroll={mainScroll.onScroll}
        onLayout={mainScroll.onLayout}
        contentContainerStyle={{ padding: 16 }}
        style={{ backgroundColor: theme.color.background }}
      >
        {planMeta?.version === 2 && (
          <BuildingPlanCanvas
            onMessageBox={requestMessageBox}
            meta={planMeta}
            record={{ values, repeatable: repeatableState }}
            readOnly={isReadOnly}
            derivedCommands={buildingPlanDerivedCommands}
            onAddFloor={() => {
              const draft = createEmptyRepeatableInstance(floorInfo);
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
            onFocusRow={(path) => {
              const first = path[0];
              const row = repeatableState[first.key]?.[first.index];
              if (row)
                openRepeatableEditor({
                  field: floorInfo.field,
                  controller: formRepeatableController,
                  parentPath: [],
                  repeatableKey: floorInfo.preferredKey,
                  repInfo: floorInfo,
                  instanceId: row.id,
                  instanceIndex: first.index,
                  mode: 'edit',
                  buildingPlanFocusPath: path,
                });
            }}
          />
        )}
        {activeSectionBody || renderElements(elements, renderOptions)}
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
              onBack={popRepeatableScreen}
              onEdit={(instanceId) =>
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
                })
              }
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
              onBack={popRepeatableScreen}
              onSave={handleRepeatableSave}
              submissionReporter={submissionReporter}
              renderElements={renderElements}
              labelPosition={labelPosition}
              labelWidthPercent={labelWidthPercent}
              readOnly={isReadOnly || screen.controller?.canEdit?.() === false}
              // Existing rows open in the record's current mode unless the host asks otherwise.
              initialMode={repeatableEntryMode ?? interactionMode}
              validateBeforeSave
              keyboardScrollOffset={keyboardScrollOffset}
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
          <MediaPickerProvider picker={mediaPicker}>
            <FieldRegistryProvider registry={registry} renderers={renderers}>
              <FormRendererInner
                showHeader={showHeader}
                activeRepeatableScreen={activeRepeatableScreen}
                formName={formName}
                interactionMode={interactionMode}
                requestCancel={typeof onRequestClose === 'function' ? requestCancel : undefined}
                handlePrimaryAction={hasPrimaryAction ? handlePrimaryAction : undefined}
                enterEditMode={enterEditMode}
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
              <OperationAlertDialog
                visible={Boolean(activeAlert)}
                alert={activeAlert}
                onClose={closeAlert}
              />
            </FieldRegistryProvider>
          </MediaPickerProvider>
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
      rightAction = {
        id: 'enter-edit-mode',
        label: 'Edit',
        variant: 'edit',
        onPress: enterEditMode,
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
          onTitlePress={canOpenNavigationSheet ? () => setNavigationSheetVisible(true) : undefined}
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
        onClose={() => setNavigationSheetVisible(false)}
        onSelectSection={(sectionId) => {
          setNavigationSheetVisible(false);
          onNavigateToSection?.(sectionId);
        }}
        onSelectIssue={(issue) => {
          setNavigationSheetVisible(false);
          onSelectValidationIssue?.(issue);
        }}
      />
    </View>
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

    if (!hasSections && (validationEnabled || hasIssues)) {
      setActiveTab('issues');
      return;
    }

    if (hasSections && activeTab !== 'sections' && !validationEnabled && !hasIssues) {
      setActiveTab('sections');
    }
  }, [activeTab, hasIssues, hasSections, validationEnabled, visible]);

  const validationCount = hasIssues ? issues.length : 0;

  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      onRequestClose={onClose}
      statusBarTranslucent
    >
      <Pressable
        style={{
          flex: 1,
          backgroundColor: 'rgba(0, 0, 0, 0.35)',
          justifyContent: 'flex-end',
        }}
        onPress={onClose}
      >
        <Pressable
          onPress={(event) => event.stopPropagation()}
          style={{
            backgroundColor: theme.color.background,
            borderTopLeftRadius: theme.borderRadius.lg ?? 16,
            borderTopRightRadius: theme.borderRadius.lg ?? 16,
            borderWidth: 1,
            borderColor: theme.color.border,
            borderBottomWidth: 0,
            maxHeight: '72%',
            overflow: 'hidden',
          }}
        >
          <View
            style={{
              alignItems: 'center',
              paddingTop: 10,
              paddingBottom: 6,
            }}
          >
            <View
              style={{
                width: 44,
                height: 4,
                borderRadius: 999,
                backgroundColor: theme.color.border,
              }}
            />
          </View>
          <View
            style={{
              paddingHorizontal: 16,
              paddingBottom: 12,
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'space-between',
              borderBottomWidth: 1,
              borderBottomColor: theme.color.border,
            }}
          >
            <Text
              style={{
                color: theme.color.foreground,
                fontWeight: theme.fontWeight.bold,
                fontSize: theme.fontSize.lg,
                flex: 1,
                marginRight: 12,
              }}
              numberOfLines={1}
            >
              {title || 'Form navigation'}
            </Text>
            <Pressable
              onPress={onClose}
              style={({ pressed }) => ({
                paddingVertical: 8,
                paddingHorizontal: 12,
                borderRadius: 999,
                backgroundColor: pressed ? theme.color.cancelHoverBg : theme.color.cancelBg,
              })}
            >
              <Text style={{ color: theme.color.cancelFg, fontWeight: '600' }}>Done</Text>
            </Pressable>
          </View>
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
              style={({ pressed }) => ({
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
                opacity: hasSections ? 1 : 0.9,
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
              style={({ pressed }) => ({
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
          <ScrollView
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
                  <View>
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
          </ScrollView>
        </Pressable>
      </Pressable>
    </Modal>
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

const PLAN_SOURCE_LABELS = {
  floor: 'Floor default',
  room: 'Room default',
  physical_wall: 'This wall',
  room_face: 'This room side',
  construction_segment: 'This wall portion',
  schema: 'Form default',
};

// How a building plan field presents its position and the source of its value: a tag after
// the label, and inside the control either the source or the reset button.
function buildingPlanFieldPresentation(planField, readOnly, controller) {
  if (!planField) return null;
  const labelTag = planField.outside
    ? 'Exterior'
    : planField.opposite
      ? 'Opposite face'
      : !planField.source
        ? null
        : planField.scope === 'physical_wall'
          ? 'Shared physical wall'
          : 'Room side';
  if (!planField.source) return labelTag ? { labelTag } : null;
  const { mode, scope } = planField.source;
  const canReset = planField.inheritable && mode === 'override' && !readOnly;
  return {
    labelTag,
    sourceMode: mode === 'inherit' ? 'inherit' : 'override',
    sourceLabel: PLAN_SOURCE_LABELS[scope] || scope,
    onResetSource: canReset ? () => controller.resetBuildingPlanProperty(planField.dataName) : null,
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
        <View style={{ marginBottom: 16 }}>
          {description ? (
            <Text style={{ color: theme.color.description, marginBottom: 4 }}>{description}</Text>
          ) : null}
          <Text style={{ color: theme.color.description }}>
            {instances.length} item{instances.length === 1 ? '' : 's'}
          </Text>
        </View>
        {instances.length === 0 ? (
          <Text style={{ color: theme.color.description }}>No entries yet.</Text>
        ) : (
          instances.map((instance, index) => (
            <View
              key={instance.id}
              style={{
                borderWidth: 1,
                borderColor: theme.color.border,
                borderRadius: 14,
                padding: 14,
                marginBottom: 12,
                backgroundColor: theme.color.section,
                flexDirection: 'row',
                alignItems: 'center',
                justifyContent: 'space-between',
              }}
            >
              <Text
                style={{
                  fontWeight: '600',
                  color: theme.color.foreground,
                  flex: 1,
                  marginRight: 12,
                }}
                numberOfLines={1}
              >
                {getEntryTitle(screen.field, instance, index)}
              </Text>
              <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                <Pressable
                  onPress={() => onEdit(instance.id)}
                  style={({ pressed }) => ({
                    flexDirection: 'row',
                    alignItems: 'center',
                    paddingVertical: 6,
                    paddingHorizontal: 12,
                    borderRadius: 999,
                    backgroundColor: pressed ? theme.color.cancelHoverBg : theme.color.cancelBg,
                    marginRight: 8,
                  })}
                >
                  <Text style={{ color: theme.color.cancelFg, marginRight: 4 }}>View</Text>
                  <ChevronRight size={14} color={theme.color.cancelFg} strokeWidth={2} />
                </Pressable>
                {!readOnly && (
                  <Pressable
                    onPress={() => onRemove(instance.id)}
                    style={({ pressed }) => ({
                      paddingVertical: 6,
                      paddingHorizontal: 12,
                      borderRadius: 999,
                      backgroundColor: pressed ? '#fce8e8' : '#fdecec',
                    })}
                  >
                    <Text style={{ color: theme.color.error }}>Remove</Text>
                  </Pressable>
                )}
              </View>
            </View>
          ))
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
  onBack,
  onSave,
  submissionReporter,
  renderElements,
  labelPosition,
  labelWidthPercent,
  readOnly: parentReadOnly,
  initialMode = 'readonly',
  validateBeforeSave = true,
  keyboardScrollOffset,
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
  const editorScroll = useKeyboardAwareScroll({
    scrollOffset: keyboardScrollOffset,
  });
  const fieldContainerRefs = useRef(new Map());
  const fieldInputRefs = useRef(new Map());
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
  const incomingPlanValues = useRef(null);
  const domainRevision = screen.buildingPlan?.editor.getState().revision;
  useEffect(() => {
    const context = screen.buildingPlan;
    if (context)
      context.editor
        .evaluate(context.evaluator, context.evaluationValues)
        .catch((error) => setPlanIssues([{ message: error.message }]));
  }, [domainRevision, screen.buildingPlan]);
  useEffect(() => {
    const context = screen.buildingPlan;
    if (!context) return;
    return context.editor.subscribe(() => {
      setPlanRevision(context.editor.getRevision());
      setPlanIssues([]);
      // Opening a child also publishes; browsing a readonly row is not a value write.
      if (readOnly || !context.editor.hasEditor(context.scopeId)) return;
      const row = resolveBuildingPlanRow(context.editor.getRecord(), context.path);
      if (!row) return;
      const own = pickOwnedValues(screen.repInfo?.fields, row.values);
      incomingPlanValues.current = JSON.stringify(own);
      setValues(own);
      for (const [key, rows] of Object.entries(row.repeatable || {}))
        setRepeatableInstances(key, rows, []);
    });
  }, [screen.buildingPlan, screen.repInfo, setValues, setRepeatableInstances, readOnly]);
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
          const result = await settleBuildingPlanQuestions(
            context.editor,
            context.editor.completeRow(context.scopeId, row, { fieldName, finishAll }),
            requestMessageBox
          );
          if (!['draft', 'unchanged', 'invalid'].includes(result.status))
            setPlanIssues(result.issues);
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
    [screen.buildingPlan, getEventBinding, requestMessageBox]
  );
  completePlanRowRef.current = completePlanRow;
  useEffect(() => {
    completePlanRow();
  }, [values, repeatable, completePlanRow]);
  const titleDatasets = useMemo(() => buildTitleDatasetIndex(schema), [schema]);
  const entryTitle =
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
        const row = resolveBuildingPlanRow(context.editor.getRecord(), context.path);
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

  const hasEntryChanges = useMemo(
    () =>
      !deepEqual(values, initialSnapshotRef.current.values) ||
      !deepEqual(repeatable, initialSnapshotRef.current.repeatable),
    [repeatable, values]
  );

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

  const registerFieldInput = useCallback((fieldName, node) => {
    if (!fieldName) return;
    if (node) {
      fieldInputRefs.current.set(fieldName, node);
      return;
    }
    fieldInputRefs.current.delete(fieldName);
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
      const target = input || container;
      if (!target) {
        return;
      }
      editorScroll.scrollToTarget(target);
      if (typeof input?.focus === 'function') {
        requestAnimationFrame(() => {
          input.focus();
        });
      }
    },
    [editorScroll]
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
    },
    [editorSectionMetadata, focusSectionById]
  );

  const navigateToValidationIssue = useCallback(
    (issue) => {
      if (!issue?.fieldName) {
        return;
      }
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
    },
    [editorFieldToSectionPath, editorSectionMetadata, focusFieldByName]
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
  const keepEntryValidationNavigation = useValidationNavigation(
    submitCount,
    entryValidationSummary?.hasErrors
  );
  const canOpenNavigationSheet =
    forceShowNavigationPanel || hasSectionNodes(editorSectionTree) || keepEntryValidationNavigation;

  const handleSave = async () => {
    if (readOnly) return;
    await pendingPlanCompletion.current;
    const completed = await completePlanRow(null, true);
    if (completed && !['applied', 'unchanged'].includes(completed.status)) return;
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
    state: { values, visible, required, read_only, errors },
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

  return (
    <View style={{ flex: 1, backgroundColor: theme.color.background }}>
      <FormHeader
        formName={headerTitle}
        mode={readOnly ? 'readonly' : 'edit'}
        leftAction={leftAction}
        rightAction={rightAction}
        showPrimaryActionsInViewMode={false}
        onTitlePress={canOpenNavigationSheet ? () => setNavigationSheetVisible(true) : undefined}
      />
      <KeyboardFormScrollView
        ref={editorScroll.scrollRef}
        onScroll={editorScroll.onScroll}
        onLayout={editorScroll.onLayout}
        contentContainerStyle={{ padding: 16 }}
        style={{ backgroundColor: theme.color.background }}
      >
        {screen.buildingPlan &&
          ['floors', 'rooms'].includes(
            screen.buildingPlan.editor.resolveRow(screen.buildingPlan.path).node.nodeKey
          ) && (
            <BuildingPlanCanvas
              onMessageBox={requestMessageBox}
              context={screen.buildingPlan}
              readOnly={readOnly}
              onFocusRow={(indexPath) => {
                const record = screen.buildingPlan.editor.getRecord();
                let row = record;
                const path = indexPath.map((part) => {
                  row = row.repeatable[part.key][part.index];
                  return { key: part.key, id: row.id };
                });
                const local = path.slice(screen.buildingPlan.path.length);
                if (!local.length) return;
                const target = local.at(-1);
                const info = controller.repeatableMetadata.byPreferredKey?.get(target.key);
                // Opened for a validation issue: the nested row focuses the issue's field.
                const { focusPath, focusIssue } = screen.buildingPlan;
                const forIssue =
                  focusIssue && JSON.stringify(indexPath) === JSON.stringify(focusPath);
                if (info)
                  screen.openBuildingPlanRow?.({
                    field: info.field,
                    controller,
                    parentPath: local.slice(0, -1),
                    repeatableKey: target.key,
                    repInfo: info,
                    instanceId: target.id,
                    mode: 'edit',
                    draft: row,
                    ...(forIssue ? { validationFocus: focusIssue } : {}),
                  });
              }}
            />
          )}
        {planIssues.length > 0 && (
          <Text accessibilityRole="alert" style={{ color: theme.color.error }}>
            {planIssues.map((issue) => issue.message).join(' ')}
          </Text>
        )}
        {activeSectionBody || renderElements(screen.repInfo?.field?.elements || [], renderOptions)}
      </KeyboardFormScrollView>
      <FormNavigationSheet
        visible={navigationSheetVisible}
        title={screen.field?.label || 'Entry navigation'}
        sections={editorSectionTree}
        issues={showEntryValidationList ? entryNavigationIssues : []}
        validationEnabled={submitCount > 0}
        activeSectionId={activeDrilldownSectionId}
        onClose={() => setNavigationSheetVisible(false)}
        onSelectSection={(sectionId) => {
          setNavigationSheetVisible(false);
          navigateToEditorSection(sectionId);
        }}
        onSelectIssue={(issue) => {
          setNavigationSheetVisible(false);
          navigateToValidationIssue(issue);
        }}
      />
      <OperationAlertDialog
        visible={Boolean(activeAlert)}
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
  const { theme } = useTheme();

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onKeepEditing}
      statusBarTranslucent
    >
      <Pressable
        style={{
          flex: 1,
          backgroundColor: 'rgba(0, 0, 0, 0.35)',
          justifyContent: 'center',
          padding: 24,
        }}
        onPress={onKeepEditing}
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
                marginBottom: 8,
              }}
            >
              Discard changes?
            </Text>
            <Text style={{ color: theme.color.description }}>
              You have unsaved changes in this entry that will be lost.
            </Text>
          </View>
          <View style={{ flexDirection: 'row', justifyContent: 'flex-end' }}>
            <Pressable
              onPress={onKeepEditing}
              style={({ pressed }) => ({
                paddingVertical: 10,
                paddingHorizontal: 14,
                borderRadius: 999,
                backgroundColor: pressed ? theme.color.cancelHoverBg : theme.color.cancelBg,
                marginRight: 10,
              })}
            >
              <Text style={{ color: theme.color.cancelFg }}>Keep editing</Text>
            </Pressable>
            <Pressable
              onPress={onDiscard}
              style={({ pressed }) => ({
                paddingVertical: 10,
                paddingHorizontal: 14,
                borderRadius: 999,
                backgroundColor: pressed ? '#fce8e8' : '#fdecec',
              })}
            >
              <Text style={{ color: theme.color.error, fontWeight: '600' }}>Discard</Text>
            </Pressable>
          </View>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

function RepeatableRemoveDialog({ visible, entryTitle, onCancel, onConfirm }) {
  const { theme } = useTheme();

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onCancel}
      statusBarTranslucent
    >
      <Pressable
        style={{
          flex: 1,
          backgroundColor: 'rgba(0, 0, 0, 0.35)',
          justifyContent: 'center',
          padding: 24,
        }}
        onPress={onCancel}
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
                marginBottom: 8,
              }}
            >
              Remove this entry?
            </Text>
            <Text style={{ color: theme.color.description }}>
              {entryTitle ? `${entryTitle}\n\n` : ''}
              This cannot be undone.
            </Text>
          </View>
          <View style={{ flexDirection: 'row', justifyContent: 'flex-end' }}>
            <Pressable
              onPress={onCancel}
              style={({ pressed }) => ({
                paddingVertical: 10,
                paddingHorizontal: 14,
                borderRadius: 999,
                backgroundColor: pressed ? theme.color.cancelHoverBg : theme.color.cancelBg,
                marginRight: 10,
              })}
            >
              <Text style={{ color: theme.color.cancelFg }}>Cancel</Text>
            </Pressable>
            <Pressable
              onPress={onConfirm}
              style={({ pressed }) => ({
                paddingVertical: 10,
                paddingHorizontal: 14,
                borderRadius: 999,
                backgroundColor: pressed ? '#fce8e8' : '#fdecec',
              })}
            >
              <Text style={{ color: theme.color.error, fontWeight: '600' }}>Remove</Text>
            </Pressable>
          </View>
        </Pressable>
      </Pressable>
    </Modal>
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
          {/* Buttons are stacked at full width. The first is the default action and keeps the
              primary style; the others are secondary. The schema's order is kept. */}
          <View style={{ gap: 8 }}>
            {(alert?.buttons || [{ id: 'OK', label: 'OK' }]).map((button, index) => {
              const primary = index === 0;
              return (
                <Pressable
                  key={button.id}
                  accessibilityRole="button"
                  onPress={() => onClose(alert?.resolve ? { value: button.id, input } : undefined)}
                  style={({ pressed }) => ({
                    minHeight: theme.control?.height ?? 48,
                    paddingHorizontal: 16,
                    alignItems: 'center',
                    justifyContent: 'center',
                    borderRadius: theme.borderRadius.md,
                    borderWidth: 1,
                    borderColor: primary
                      ? theme.color.buttonBorder
                      : theme.color.borderStrong || theme.color.border,
                    backgroundColor: primary
                      ? pressed
                        ? theme.color.buttonHoverBg
                        : theme.color.buttonBg
                      : pressed
                        ? theme.color.fillPress || theme.color.cancelHoverBg
                        : theme.color.background,
                  })}
                >
                  <Text
                    style={{
                      color: primary ? theme.color.buttonFg : theme.color.foreground,
                      fontWeight: '600',
                      fontSize: theme.fontSize.md,
                    }}
                  >
                    {button.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

function RecordReviewBoundary({ children, state, schema, snapshot, messages, pending, issues }) {
  return (
    <View style={{ flex: 1 }}>
      {issues?.length ? (
        <Text accessibilityRole="alert">{issues.map((issue) => issue.message).join('\n')}</Text>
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
        <FormRendererContent {...props} />
      </RecordCoordinatorProvider>
    </BuildingPlanPresentationProvider>
  );
}
