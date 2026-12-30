import { useBuildingPlanPresentation } from './building-plan/presentation.jsx';
import { PlanFeetInput, usePlanFeetField } from './building-plan/plan-feet-field.jsx';
import { NumericFieldComponent } from './field-components/numeric-field.js';
import React, { useState, useCallback, useMemo } from 'react';
import { View, Pressable } from 'react-native';
import { Info, ImageIcon, Columns2, Link2, RotateCcw } from './icons.js';
import { useFieldRegistry } from './field-registry-context.jsx';
import { useTheme } from './theme-context.jsx';
import { useImageResolver } from './image-resolver-context.jsx';
import { Text } from './typography.jsx';
import { DescriptionSheet, ImageSheet, SupportingImageFigure } from './field-help-sheets.jsx';

const LABEL_SIDE = 'side';
// About the width of a long word at the label's size.
const LABEL_MIN_WIDTH = 96;

export function FieldRenderer({
  field,
  value,
  onChange,
  readOnly,
  required,
  error: formError,
  labelPosition = 'top',
  labelWidthPercent = 30,
  onKeyDown,
  onFocus,
  eventInteractions,
  // A choice's Other box left: (dataName). Plan entries save their row then, as when a text
  // field is left; the authors' blur event is not sent (2026-12-12).
  onFinishTyping = null,
  inputRef,
  showError = true,
  // Building plan fields only. All optional and presentational; the words are core's, in the
  // plan's language (G35, 2026-12-15).
  labelTag = null, // where the field sits, e.g. "Room side"
  labelTagNote = null, // { title, body }: a shared wall's note; the tag opens it
  sourceMode = null, // 'inherit' (the source, e.g. "Floor default") | 'reset' (Reset)
  sourceLabel = null, // the source's name, or Reset's
  sourceDescription = null, // e.g. "Inherited: Floor default", "Reset to inheritance"
  onResetSource = null, // returns an overridden value to the inherited one
}) {
  const presentation = useBuildingPlanPresentation();
  field = presentation.field(field);
  const registry = useFieldRegistry();
  const { theme } = useTheme();
  const resolveImage = useImageResolver();
  const [isDescriptionOpen, setDescriptionOpen] = useState(false);
  const [isTagNoteOpen, setTagNoteOpen] = useState(false);
  const [isImageOpen, setImageOpen] = useState(false);

  const FieldComponent = registry.getFieldComponent(field.type);
  // The plan's own lengths and thicknesses in a form in feet and inches; an application's own
  // number component is given a plain number as before.
  const feet = usePlanFeetField({
    presentation,
    field,
    value,
    enabled: FieldComponent === NumericFieldComponent && presentation.readsFeet(field),
    onChange,
  });
  const error = feet?.message ?? formError;
  const isLabelField = field.type === 'LabelField';
  const effectiveLabelPosition = isLabelField ? 'top' : labelPosition;
  const isLabelSide = effectiveLabelPosition === LABEL_SIDE;

  // Description mode handling (matches web behavior)
  const descriptionMode = field.description_mode || 'default';
  const hasDescription = field.description && typeof field.description === 'string';
  const hasSubtextDescription = hasDescription && descriptionMode === 'subtext';
  const hasDialogDescription = hasDescription && descriptionMode !== 'subtext';

  // Supporting image handling
  const supportingImage = useMemo(() => {
    if (!field.supporting_image) return null;
    if (!field.supporting_image_path) return null;
    const displayMode = field.supporting_image_display || 'default';
    return { path: field.supporting_image_path, displayMode };
  }, [field.supporting_image, field.supporting_image_path, field.supporting_image_display]);

  const hasDialogImage = supportingImage && supportingImage.displayMode === 'dialog';
  const hasInlineImage = supportingImage && supportingImage.displayMode !== 'dialog';

  // Resolve the image source using the image resolver
  const resolvedImageSource = useMemo(() => {
    if (!supportingImage) return null;
    return resolveImage(supportingImage.path);
  }, [supportingImage, resolveImage]);

  const openDescription = useCallback(() => setDescriptionOpen(true), []);
  const closeDescription = useCallback(() => setDescriptionOpen(false), []);
  const openImage = useCallback(() => setImageOpen(true), []);
  const closeImage = useCallback(() => setImageOpen(false), []);

  if (!FieldComponent) {
    return (
      <View style={{ marginBottom: 16 }}>
        <View style={styles.labelRow}>
          <Text style={{ fontWeight: theme.fontWeight.medium, color: theme.color.label, flex: 1 }}>
            {field.label}{' '}
            {required ? <Text style={{ color: theme.color.error }}>*</Text> : ''}
          </Text>
        </View>
        <Text style={{ color: theme.color.error }}>Unsupported field type: {field.type}</Text>
      </View>
    );
  }

  const label = field.label || field.data_name || '';

  // Render label control icons (info, image, etc.)
  const renderLabelControls = () => {
    const controls = [];

    // Supporting image icon (when display mode is 'dialog' and image is resolvable)
    if (hasDialogImage && resolvedImageSource) {
      controls.push(
        <Pressable
          key="supporting-image"
          onPress={openImage}
          hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
          style={({ pressed }) => [styles.iconButton, pressed && styles.iconButtonPressed]}
          accessibilityLabel={`View supporting image for ${label}`}
          accessibilityRole="button"
        >
          <ImageIcon size={16} color={theme.color.icon} strokeWidth={2} />
        </Pressable>
      );
    }

    // Description info icon (when display mode is not 'subtext')
    if (hasDialogDescription) {
      controls.push(
        <Pressable
          key="description"
          onPress={openDescription}
          hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
          style={({ pressed }) => [styles.iconButton, pressed && styles.iconButtonPressed]}
          accessibilityLabel={`View description for ${label}`}
          accessibilityRole="button"
        >
          <Info size={16} color={theme.color.icon} strokeWidth={2} />
        </Pressable>
      );
    }

    if (controls.length === 0) return null;

    return <View style={styles.controlsContainer}>{controls}</View>;
  };

  // Fields are separated by space, not by a line. The reserved error row below each control
  // provides most of it.
  const fieldContainerStyle = {
    paddingVertical: 2,
  };

  // Label row with text and controls
  // The label keeps at least LABEL_MIN_WIDTH beside its tag and icons. When that does not fit
  // (side labels on a phone), the row wraps and the tag and icons move under the label, instead
  // of squeezing the label until a word breaks or an icon is pushed out of the column.
  const labelControls = renderLabelControls();
  const labelNode = (
    <View style={styles.labelRow}>
      <Text
        style={{
          fontWeight: theme.fontWeight.medium,
          color: theme.color.label,
          flexGrow: 1,
          flexShrink: 1,
          flexBasis: 0,
          minWidth: labelTag || labelControls ? LABEL_MIN_WIDTH : 0,
          fontSize: theme.fontSize.base,
        }}
      >
        {label}{' '}
        {/* A required field's asterisk in the form's validation red (2026-12-14). */}
        {required ? <Text style={{ color: theme.color.error }}>*</Text> : ''}
      </Text>
      {/* Where the field sits: plain muted words after the label (G35, style C). A shared wall's
          tag opens its note, as on the web: here in the sheet field help uses. */}
      {labelTag && labelTagNote ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`${labelTag}: ${labelTagNote.title}`}
          onPress={() => setTagNoteOpen(true)}
          hitSlop={{ top: 8, bottom: 8, left: 6, right: 6 }}
          style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}
        >
          <Columns2 size={12} strokeWidth={2.4} color={theme.color.description} />
          <Text
            style={{
              color: theme.color.description,
              fontSize: 12,
              fontWeight: theme.fontWeight.medium,
              textDecorationLine: 'underline',
              textDecorationStyle: 'dotted',
            }}
          >
            {labelTag}
          </Text>
        </Pressable>
      ) : labelTag ? (
        <Text
          style={{
            color: theme.color.description,
            fontSize: 12,
            fontWeight: theme.fontWeight.medium,
          }}
        >
          {labelTag}
        </Text>
      ) : null}
      {labelControls}
    </View>
  );

  // Subtext description (shown below label)
  const subtextNode = hasSubtextDescription ? (
    <Text
      style={[
        styles.subtextDescription,
        { color: theme.color.description, fontSize: theme.fontSize.subtext || theme.fontSize.sm },
      ]}
    >
      {field.description}
    </Text>
  ) : null;

  // Inline supporting image (when display mode is 'default' or not 'dialog'): a framed figure
  // that opens the image sheet.
  const inlineImageNode =
    hasInlineImage && resolvedImageSource ? (
      <SupportingImageFigure source={resolvedImageSource} label={label} onOpen={openImage} />
    ) : null;

  // Where a building plan value comes from, only where it isn't obvious (G35): a tag naming the
  // source while inherited, the reset button once the value is set on the row with one behind
  // it; nothing when nothing is behind it. Inside text and number controls; under the others.
  const sourceInside =
    ['inherit', 'reset'].includes(sourceMode) && ['TextField', 'NumericField'].includes(field.type);
  const sourceNode =
    sourceMode === 'reset' && onResetSource ? (
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={sourceDescription || undefined}
        onPress={onResetSource}
        hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
        style={({ pressed }) => ({
          minHeight: 34,
          paddingHorizontal: 10,
          flexDirection: 'row',
          alignItems: 'center',
          gap: 4,
          borderRadius: 6,
          borderWidth: 1,
          borderColor: theme.color.borderStrong,
          backgroundColor: pressed ? theme.color.fillPress : theme.color.background,
        })}
      >
        <RotateCcw size={12} strokeWidth={2.4} color={theme.color.foreground} />
        <Text
          style={{
            color: theme.color.foreground,
            fontSize: 12,
            fontWeight: theme.fontWeight.semibold,
          }}
        >
          {sourceLabel}
        </Text>
      </Pressable>
    ) : sourceMode === 'inherit' ? (
      <View
        accessibilityLabel={sourceDescription || undefined}
        style={{
          minHeight: 28,
          paddingHorizontal: 8,
          flexDirection: 'row',
          alignItems: 'center',
          gap: 4,
          borderRadius: 6,
          backgroundColor: theme.color.fillPress,
        }}
      >
        <Link2 size={12} strokeWidth={2.4} color={theme.color.description} />
        <Text
          style={{
            color: theme.color.description,
            fontSize: 12,
            fontWeight: theme.fontWeight.semibold,
          }}
        >
          {sourceLabel}
        </Text>
      </View>
    ) : null;

  const inputProps = {
    name: field.data_name,
    accessibilityLabel: label,
    readOnly,
    required,
    // Lets text controls draw their invalid state; other controls ignore it.
    invalid: Boolean(error),
    ...(sourceInside
      ? {
          style: {
            // Room for the source by its label's length (translated ones run to 22 characters).
            paddingRight: String(sourceLabel || '').length * 7 + 56,
            // An inherited value reads as linked, not typed. 'solid' is set explicitly: Android
            // keeps a removed dashed border when the value is overridden.
            ...(sourceMode === 'inherit' && !readOnly
              ? {
                  borderStyle: 'dashed',
                  backgroundColor: theme.color.fill,
                  color: theme.color.description,
                }
              : { borderStyle: 'solid' }),
          },
        }
      : null),
    onFocus: (event) => {
      // The field name lets the form find the whole field to keep above the keyboard; its type
      // tells which keyboard opens (text, numbers), whose height is remembered for the bar.
      onFocus?.(event, field.data_name, feet ? 'TextField' : field.type);
      if (['TextField', 'NumericField'].includes(field.type))
        eventInteractions?.('focus', field.data_name);
    },
    ...(eventInteractions && ['TextField', 'NumericField'].includes(field.type)
      ? {
          onBlur: () => eventInteractions('blur', field.data_name),
        }
      : {}),
    ref: inputRef,
  };

  const fieldInput = isLabelField ? null : feet ? (
    <PlanFeetInput feet={feet} onKeyDown={onKeyDown} inputProps={inputProps} />
  ) : (
    <FieldComponent
      field={field}
      value={presentation.toDisplay(field, value)}
      onChange={onChange && ((next) => onChange(presentation.fromDisplay(field, next)))}
      onKeyDown={onKeyDown}
      readOnly={readOnly}
      inputProps={inputProps}
      {...(onFinishTyping &&
      field.allow_other &&
      ['SingleChoiceField', 'MultiChoiceField'].includes(field.type)
        ? { onOtherBlur: () => onFinishTyping(field.data_name) }
        : {})}
    />
  );

  const fieldControl = !sourceNode ? (
    fieldInput
  ) : sourceInside ? (
    <View style={{ justifyContent: 'center' }}>
      {fieldInput}
      <View style={{ position: 'absolute', right: 7 }}>{sourceNode}</View>
    </View>
  ) : (
    <View style={{ gap: 6 }}>
      {fieldInput}
      <View style={{ flexDirection: 'row' }}>{sourceNode}</View>
    </View>
  );

  // Error container with reserved height to prevent layout shifts
  const errorNode = showError ? (
    <View style={{ minHeight: 18, marginTop: 4 }}>
      {error ? (
        <Text
          style={{
            color: theme.color.error,
            fontSize: theme.fontSize.xs,
            lineHeight: 16,
            fontWeight: theme.fontWeight.medium,
          }}
        >
          {error}
        </Text>
      ) : null}
    </View>
  ) : null;

  // The description and the image open as bottom sheets titled with the label. The image sheet
  // serves both display modes: the image button and a tap on the inline figure.
  const helpSheets = (
    <>
      {labelTagNote ? (
        <DescriptionSheet
          visible={isTagNoteOpen}
          onClose={() => setTagNoteOpen(false)}
          title={labelTagNote.title}
          description={labelTagNote.body}
        />
      ) : null}
      {hasDialogDescription ? (
        <DescriptionSheet
          visible={isDescriptionOpen}
          onClose={closeDescription}
          title={label}
          description={field.description}
        />
      ) : null}
      {resolvedImageSource ? (
        <ImageSheet
          visible={isImageOpen}
          onClose={closeImage}
          title={label}
          source={resolvedImageSource}
        />
      ) : null}
    </>
  );

  // LabelField content (no input, just label)
  if (isLabelField) {
    return (
      <View style={fieldContainerStyle}>
        {labelNode}
        {subtextNode}
        {inlineImageNode}
        {helpSheets}
      </View>
    );
  }

  // Side label layout
  if (isLabelSide) {
    return (
      <View style={[fieldContainerStyle, { flexDirection: 'row' }]}>
        <View style={{ width: `${labelWidthPercent}%`, marginRight: 12 }}>
          {labelNode}
          {subtextNode}
        </View>
        <View style={{ flex: 1 }}>
          {inlineImageNode}
          {fieldControl}
          {errorNode}
        </View>
        {helpSheets}
      </View>
    );
  }

  // Top label layout (default)
  return (
    <View style={fieldContainerStyle}>
      {labelNode}
      {subtextNode}
      {inlineImageNode}
      {fieldControl}
      {errorNode}
      {helpSheets}
    </View>
  );
}

// Styles
const styles = {
  labelRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    columnGap: 8,
    rowGap: 2,
    minHeight: 24,
    marginBottom: 4,
  },
  controlsContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  iconButton: {
    padding: 4,
    borderRadius: 4,
  },
  iconButtonPressed: {
    opacity: 0.6,
  },
  subtextDescription: {
    marginTop: 2,
    marginBottom: 4,
    lineHeight: 18,
  },
};
