// The help a field gives besides its label: a description and a supporting image.
//
// - An inline image is a framed figure at the field's width, at most 180pt tall, in the image's
//   own shape; tapping it opens the image sheet, as the image button after the label does.
// - The description and the image open as bottom sheets titled with the field's label. The
//   image sheet zooms with two fingers (ZoomableImage).
import React, { useEffect, useState } from 'react';
import { Dimensions, Image, Pressable, ScrollView, View } from 'react-native';
import { Maximize2 } from 'lucide-react-native';
import { useTheme } from './theme-context.jsx';
import { Text } from './typography.jsx';
import { BottomSheet, BottomSheetHeader, bottomSheetSurface } from './bottom-sheet.jsx';
import { ZoomableImage } from './zoomable-image.jsx';
import { fitImage } from './pinch-zoom.js';

const INLINE_MAX_HEIGHT = 180;
const IMAGE_SHEET_SHARE = 0.85;
// The image sheet's header, padding and room below the image.
const IMAGE_SHEET_CHROME = 140;

function bundledSize(source) {
  if (typeof source !== 'number' || typeof Image.resolveAssetSource !== 'function') return null;
  const asset = Image.resolveAssetSource(source);
  return asset?.width > 0 && asset?.height > 0
    ? { width: asset.width, height: asset.height }
    : null;
}

/**
 * An image's own size: at once for a bundled image, after loading for a URL.
 * @param {import('react-native').ImageSourcePropType | null} source
 * @returns {{ width: number, height: number } | null | undefined} undefined while loading, null
 *   when it cannot be known
 */
export function useImageSize(source) {
  const [size, setSize] = useState(() => bundledSize(source) ?? undefined);
  useEffect(() => {
    const bundled = bundledSize(source);
    if (bundled) {
      setSize(bundled);
      return undefined;
    }
    const uri = source && typeof source === 'object' ? source.uri : null;
    if (!uri || typeof Image.getSize !== 'function') {
      setSize(null);
      return undefined;
    }
    let active = true;
    setSize(undefined);
    Image.getSize(
      uri,
      (width, height) => active && setSize({ width, height }),
      () => active && setSize(null)
    );
    return () => {
      active = false;
    };
  }, [source]);
  return size;
}

/**
 * The inline image.
 * @param {{ source: object | number, label: string, onOpen: () => void }} props
 */
export function SupportingImageFigure({ source, label, onOpen }) {
  const { theme } = useTheme();
  const natural = useImageSize(source);
  const [innerWidth, setInnerWidth] = useState(0);
  const shown = fitImage(natural, innerWidth, INLINE_MAX_HEIGHT);
  let image = null;
  if (shown) {
    image = (
      <Image
        source={source}
        resizeMode="contain"
        style={{ width: shown.width, height: shown.height }}
      />
    );
  } else if (natural === null) {
    // Size unknown: the frame's width, 180pt tall, the image fitted inside.
    image = (
      <Image
        source={source}
        resizeMode="contain"
        style={{ width: '100%', height: INLINE_MAX_HEIGHT }}
      />
    );
  }
  return (
    <Pressable
      onPress={onOpen}
      accessibilityRole="button"
      accessibilityLabel={`View supporting image for ${label}`}
      // The border is 1pt on each side.
      onLayout={(event) => setInnerWidth(event.nativeEvent.layout.width - 2)}
      style={({ pressed }) => ({
        marginTop: 4,
        marginBottom: 8,
        borderWidth: 1,
        borderColor: pressed ? theme.color.borderStrong : theme.color.border,
        borderRadius: theme.borderRadius.md ?? 8,
        backgroundColor: theme.color.fill,
        overflow: 'hidden',
        alignItems: 'center',
        justifyContent: 'center',
      })}
    >
      {image}
      <View
        pointerEvents="none"
        style={{
          position: 'absolute',
          right: 6,
          bottom: 6,
          width: 28,
          height: 28,
          borderRadius: 6,
          borderWidth: 1,
          borderColor: theme.color.border,
          backgroundColor: theme.color.background,
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <Maximize2 size={14} color={theme.color.icon} strokeWidth={2} />
      </View>
    </Pressable>
  );
}

/**
 * @param {{ visible: boolean, onClose: () => void, title: string, description: string }} props
 */
export function DescriptionSheet({ visible, onClose, title, description }) {
  const { theme } = useTheme();
  return (
    <BottomSheet
      visible={visible}
      onRequestClose={onClose}
      style={bottomSheetSurface(theme, '72%')}
    >
      <BottomSheetHeader title={title} onDone={onClose} titleLines={2} />
      <ScrollView
        style={{ flexGrow: 0, flexShrink: 1 }}
        contentContainerStyle={{ padding: 16, paddingBottom: 32 }}
      >
        <Text
          style={{
            color: theme.color.foreground,
            fontSize: theme.fontSize.base,
            lineHeight: 22,
          }}
        >
          {description}
        </Text>
      </ScrollView>
    </BottomSheet>
  );
}

/**
 * @param {{ visible: boolean, onClose: () => void, title: string, source: object | number }} props
 */
export function ImageSheet({ visible, onClose, title, source }) {
  const { theme } = useTheme();
  const natural = useImageSize(source);
  const [bodyWidth, setBodyWidth] = useState(0);
  const maxHeight = Dimensions.get('window').height * IMAGE_SHEET_SHARE - IMAGE_SHEET_CHROME;
  let box = fitImage(natural, bodyWidth, maxHeight);
  if (!box && natural === null && bodyWidth > 0) {
    // Size unknown: a 4:3 box the image is fitted into.
    box = { width: bodyWidth, height: Math.min((bodyWidth * 3) / 4, maxHeight) };
  }
  return (
    <BottomSheet
      visible={visible}
      onRequestClose={onClose}
      style={bottomSheetSurface(theme, `${IMAGE_SHEET_SHARE * 100}%`)}
    >
      <BottomSheetHeader title={title} onDone={onClose} titleLines={2} />
      <View
        onLayout={(event) => setBodyWidth(event.nativeEvent.layout.width - 32)}
        style={{ padding: 16, paddingBottom: 28, alignItems: 'center' }}
      >
        {box ? (
          <ZoomableImage
            source={source}
            width={box.width}
            height={box.height}
            accessibilityLabel={`Supporting image for ${title}`}
            style={{ borderRadius: theme.borderRadius.md ?? 8 }}
          />
        ) : null}
      </View>
    </BottomSheet>
  );
}
