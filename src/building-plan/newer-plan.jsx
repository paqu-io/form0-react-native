import React, { useMemo } from 'react';
import { View } from 'react-native';
import { expandBuildingPlanSchema, findNewerBuildingPlanVersion } from 'form0-core/runtime';
import { useTheme } from '../theme-context.jsx';
import { Text } from '../typography.jsx';

/**
 * A plan saved by a newer version of the app than this one's core reads (step 6, 2, unit 7,
 * 2026-12-12), as on web: the record opens read-only, with a dialog saying why; the plan shows a
 * message in its canvas's place, without its tools or Floors list. Core refuses to read or save
 * such a plan, so nothing is written over it.
 */

const NEWER =
  'This building plan was saved with a newer version of the app. Update the app to see or change it.';
const READ_ONLY = 'This record opens read-only';
const versionLine = (newer) =>
  `Plan version ${newer.version}; this app reads version ${newer.supportedVersion}.`;

/**
 * The first plan in a record tree saved by a newer version, else null.
 * @returns {{ version: number, supportedVersion: number } | null}
 */
export function findNewerPlan(buildingPlanMeta, repeatable) {
  for (const meta of buildingPlanMeta || []) {
    const found = findNewerBuildingPlanVersion({ meta, record: { values: {}, repeatable } });
    if (found) return found;
  }
  return null;
}

const hasPlan = (elements) =>
  (elements || []).some(
    (field) => field?.type === 'BuildingPlanSection' || hasPlan(field?.elements)
  );

/**
 * Before the engine starts (the record's mode is chosen from it): whether the record a renderer
 * opens holds a newer plan. The engine expands the schema the same way (`use-form-engine.js`).
 */
export function useNewerPlanAtOpen(schema, initialSnapshot) {
  return useMemo(() => {
    const repeatable = initialSnapshot?.repeatable;
    if (!repeatable || !hasPlan(schema?.form?.elements)) return null;
    try {
      return findNewerPlan(expandBuildingPlanSchema(schema).buildingPlanMeta, repeatable);
    } catch {
      // A schema the engine refuses says so itself.
      return null;
    }
  }, [schema, initialSnapshot]);
}

/** The dialog the record opens with (the form's message box; its message is plain text). */
export function newerPlanDialog(newer) {
  return {
    title: READ_ONLY,
    message: `${NEWER}\n\n${versionLine(newer)}`,
    buttons: [{ id: 'OK', label: 'OK' }],
  };
}

/** The message in the canvas's place, the canvas's height, so the page keeps its layout. */
export function NewerPlanPanel({ newer }) {
  const { theme } = useTheme();
  return (
    <View
      accessibilityRole="text"
      testID="newer-plan"
      style={{
        height: 320,
        borderWidth: 1,
        borderColor: theme.color.border,
        backgroundColor: theme.color.background,
        alignItems: 'center',
        justifyContent: 'center',
        padding: 24,
        gap: 8,
        marginBottom: 16,
      }}
    >
      <Text style={{ color: theme.color.foreground, textAlign: 'center' }}>{NEWER}</Text>
      <Text style={{ color: theme.color.description, textAlign: 'center' }}>
        {versionLine(newer)}
      </Text>
    </View>
  );
}
