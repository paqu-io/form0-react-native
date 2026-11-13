import { useBuildingPlanPresentation } from './presentation.jsx';
import React, { useEffect, useMemo, useRef, useState } from "react";
import { View, Pressable, PanResponder, TextInput, Alert } from "react-native";
import Svg, {
  G,
  Polygon,
  Polyline,
  Path,
  Line,
  Rect,
  Text as SvgText,
} from "react-native-svg";
import {
  BUILDING_PLAN_ZOOM_LIMITS,
  BuildingPlanCanvasController,
  buildingPlanLabelPlacement,
  settleBuildingPlanQuestions,
} from "form0-core";
import { useTheme } from "../theme-context.jsx";
import { Text } from "../typography.jsx";
import { createBuildingPlanTouchController } from "./touch-controller.js";

const EMPTY = {
  floors: [],
  rooms: [],
  walls: [],
  columns: [],
  beams: [],
  doors: [],
  windows: [],
};
const TOOLS = [
  ["select", "Select"],
  ["pan", "Pan"],
  ["resize", "Resize"],
  ["room", "Room"],
  ["wall", "Wall"],
  ["split", "Split"],
  ["rejoin", "Rejoin"],
  ["pin", "Pin / unpin"],
  ["door", "Door"],
  ["window", "Window"],
  ["column", "Column"],
  ["beam", "Beam"],
];
// A room's name goes inside the room, clear of its walls (form0-core). The text keeps its size on
// screen unless the room is too small for it; its width is estimated at 0.6 em per character.
function roomLabel(room, zoom) {
  const fontSize = 12 / zoom;
  const { x, y, width, height } = room.rect;
  const outline = room.vertices?.length
    ? room.vertices
    : [
        { x, y },
        { x: x + width, y },
        { x: x + width, y: y + height },
        { x, y: y + height },
      ];
  const characters = String(room.displayLabel ?? "").length;
  const placement = buildingPlanLabelPlacement(outline, {
    width: characters * fontSize * 0.6,
    height: fontSize * 1.2,
  }) || { x: x + width / 2, y: y + height / 2, scale: 1 };
  return {
    x: placement.x,
    y: placement.y,
    fontSize: fontSize * placement.scale,
  };
}
// Magnetic alignment and edge auto-pan are always on (no toggle until the UI revamp).
const EDITING_POLICY = Object.freeze({
  snapping: true,
  edgeAutoPan: true,
  copyCustomAnswersAutomatically: true,
});

/** Uses the same record transaction and ordinary row navigation as the form editor. */
export function BuildingPlanCanvas({
  context,
  meta: suppliedMeta,
  record,
  readOnly = false,
  onFocusRow,
  onAddFloor,
  onMessageBox,
  // Geometry engine: the derived core when true; a floor screen's context carries its own.
  derivedCommands: derivedCommandsOption = false,
}) {
  const derivedCommands = context?.derivedCommands ?? derivedCommandsOption;
  const presentation = useBuildingPlanPresentation();
  const { theme } = useTheme();
  const current = useRef({
    context,
    record,
    readOnly,
    onFocusRow,
    onMessageBox,
  });
  current.current = { context, record, readOnly, onFocusRow, onMessageBox };
  const meta = context?.meta || suppliedMeta;
  const [scene, setScene] = useState(EMPTY);
  const [interaction, setInteraction] = useState({
    selection: null,
    draft: null,
  });
  const [freeCorners, setFreeCorners] = useState(false);
  const freeCornersRef = useRef(freeCorners);
  freeCornersRef.current = freeCorners;
  const [viewport, setViewport] = useState({ x: 20, y: 20, scale: 1 });
  const [mode, setMode] = useState("select");
  const [width, setWidth] = useState(320);
  const [issues, setIssues] = useState([]);
  const [dimensions, setDimensions] = useState({ width: "", height: "" });
  const [cutDistance, setCutDistance] = useState("");
  const runtime = useRef(null);
  const frame = useRef(null);
  const edgeFrame = useRef(null);
  const bounds = useRef({ width: 320, height: 320 });
  const pendingTouch = useRef(null);
  useEffect(() => {
    if (!meta) return;
    const controller = new BuildingPlanCanvasController({
      meta,
      managedTransactions: true,
      editingPolicy: EDITING_POLICY,
      derivedCommands,
      confirmOpeningRemoval: (issue) =>
        new Promise((resolve) =>
          Alert.alert(
            "Opening conflict",
            issue.message,
            [
              {
                text: "Keep previous layout",
                style: "cancel",
                onPress: () => resolve(false),
              },
              {
                text: "Keep position and remove",
                style: "destructive",
                onPress: () => resolve(true),
              },
            ],
            { cancelable: true, onDismiss: () => resolve(false) },
          ),
        ),
      readRecord: () =>
        current.current.context?.editor.getRecord() || current.current.record,
      writeRecord: async (_next, { operation }) => {
        const active = current.current.context;
        if (!active) return false;
        return settleBuildingPlanQuestions(
          active.editor,
          active.editor.apply(operation, { scopeId: active.scopeId }),
          current.current.onMessageBox,
        );
      },
      readOnly: () => current.current.readOnly || !current.current.context,
      focusRow: (path) => current.current.onFocusRow?.(path),
      reportIssues: setIssues,
    });
    controller.setGridSize(32);
    const selected = context?.editor.resolveRow(context.path);
    if (selected)
      controller.setActiveFloor(
        controller.floors.findIndex((floor) => floor.id === selected.floorId),
      );
    const touch = createBuildingPlanTouchController({
      controller,
      onChange: setInteraction,
      onViewport: setViewport,
      canEdit: (hit) => {
        const context = current.current.context;
        return (
          !current.current.readOnly &&
          Boolean(context) &&
          (context.editor.resolveRow(context.path).node.nodeKey === "rooms" ||
            !hit ||
            hit.collection === "rooms")
        );
      },
      scopeRoomId: () => {
        const context = current.current.context;
        if (!context) return null;
        const target = context.editor.resolveRow(context.path);
        return target.node.nodeKey === "rooms" ? target.model.id : null;
      },
      // A room is moved on its floor's screen; its own screen resizes it.
      canMoveRooms: () => {
        const context = current.current.context;
        return (
          !context ||
          context.editor.resolveRow(context.path).node.nodeKey !== "rooms"
        );
      },
    });
    touch.setFreeCorners(freeCornersRef.current);
    runtime.current = { controller, touch };
    if (context && context.focusPath?.length > context.path.length)
      current.current.onFocusRow?.(context.focusPath);
    const release = controller.subscribe(setScene);
    const unsubscribe = context?.editor.subscribe(() => {
      controller.syncFromState();
      controller.emitUpdate();
    });
    return () => {
      if (frame.current != null) cancelAnimationFrame(frame.current);
      if (edgeFrame.current != null) cancelAnimationFrame(edgeFrame.current);
      touch.cancel();
      unsubscribe?.();
      release();
      controller.dispose();
      runtime.current = null;
    };
    // A controller keeps the engine it started with: a new engine needs a new controller.
  }, [meta, context?.editor, derivedCommands]);
  useEffect(() => {
    runtime.current?.controller.syncFromState();
    runtime.current?.controller.emitUpdate();
  }, [record]);
  const touches = (event) => {
    const raw = event.nativeEvent.touches?.length
      ? event.nativeEvent.touches
      : event.nativeEvent.changedTouches;
    return (raw?.length ? Array.from(raw) : [event.nativeEvent]).map(
      (touch) => ({
        x: touch.locationX,
        y: touch.locationY,
      }),
    );
  };
  const responder = useMemo(() => {
    const stopEdgePan = () => {
      if (edgeFrame.current != null) cancelAnimationFrame(edgeFrame.current);
      edgeFrame.current = null;
    };
    const panFrame = (now) => {
      edgeFrame.current = null;
      const touch = runtime.current?.touch;
      if (!touch?.isActive()) return;
      touch.tick(bounds.current, now);
      edgeFrame.current = requestAnimationFrame(panFrame);
    };
    return PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderTerminationRequest: () => false,
      onShouldBlockNativeResponder: () => true,
      onPanResponderGrant: (event) => {
        runtime.current?.touch.begin(touches(event));
        stopEdgePan();
        edgeFrame.current = requestAnimationFrame(panFrame);
      },
      onPanResponderMove: (event) => {
        pendingTouch.current = touches(event);
        if (frame.current == null)
          frame.current = requestAnimationFrame(() => {
            frame.current = null;
            runtime.current?.touch.move(pendingTouch.current);
          });
      },
      onPanResponderRelease: (event) => {
        stopEdgePan();
        if (frame.current != null) cancelAnimationFrame(frame.current);
        frame.current = null;
        runtime.current?.touch
          .end(touches(event))
          .catch((error) => setIssues([{ message: error.message }]));
      },
      onPanResponderTerminate: () => {
        stopEdgePan();
        if (frame.current != null) cancelAnimationFrame(frame.current);
        frame.current = null;
        runtime.current?.touch.cancel();
      },
    });
  }, []);
  const selectedRoom =
    interaction.selection?.collection === "rooms"
      ? scene.rooms.find((room) => room.id === interaction.selection.id)
      : null;
  const selectedWall =
    interaction.selection?.collection === "walls"
      ? scene.walls.find((wall) => wall.id === interaction.selection.id)
      : null;
  const selectedWallLength =
    selectedWall?.points.length === 2
      ? Math.hypot(
          selectedWall.points[1].x - selectedWall.points[0].x,
          selectedWall.points[1].y - selectedWall.points[0].y,
        ) / 32
      : null;
  // Corners and dimensions are edited in a room's screen only; a floor screen draws and moves
  // rooms (as web's floor dialog does).
  const scopeRow = context ? context.editor.resolveRow(context.path) : null;
  const roomScope = scopeRow?.node.nodeKey === "rooms";
  const cornerRoomId = roomScope ? scopeRow.model.id : null;
  useEffect(() => {
    if (selectedWallLength != null)
      setCutDistance(String(selectedWallLength / 2));
  }, [selectedWall?.id, selectedWallLength]);
  useEffect(() => {
    if (selectedRoom)
      setDimensions({
        width: String(selectedRoom.rect.width / 32),
        height: String(selectedRoom.rect.height / 32),
      });
  }, [selectedRoom?.rect.width, selectedRoom?.rect.height, selectedRoom?.id]);
  const button = (label, action, disabled = false, selected = false) => (
    <Pressable
      key={label}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled, selected }}
      disabled={disabled}
      onPress={action}
      style={{
        minWidth: 44,
        minHeight: 44,
        padding: 10,
        borderWidth: 1,
        borderColor: theme.color.border,
        borderRadius: 6,
        backgroundColor: selected
          ? theme.color.section
          : theme.color.background,
        opacity: disabled ? 0.45 : 1,
        justifyContent: "center",
      }}
    >
      <Text style={{ color: theme.color.foreground }}>{label}</Text>
    </Pressable>
  );
  const point = (room, u, v) => ({
    x: room.rect.x + u * room.rect.width,
    y: room.rect.y + v * room.rect.height,
  });
  const ghost = interaction.draft;
  const roomLabels = new Map(
    scene.rooms.map((room) => [room.id, roomLabel(room, viewport.scale)]),
  );
  return (
    <View style={{ marginBottom: 16, gap: 8 }}>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
        {onAddFloor && button("Add floor", onAddFloor, readOnly)}
        {TOOLS.map(([id, label]) =>
          button(
            label,
            () => {
              setMode(id);
              runtime.current?.touch.setMode(id);
            },
            id !== "select" &&
              id !== "pan" &&
              (readOnly ||
                !context ||
                (context.editor.resolveRow(context.path).node.nodeKey ===
                "floors"
                  ? id !== "room"
                  : id === "room")),
            id === mode,
          ),
        )}
        {context &&
          button(
            "Undo",
            () =>
              setIssues(
                context.editor.undo({ scopeId: context.scopeId }).issues,
              ),
            readOnly || !context.editor.getState().canUndo,
          )}
        {context &&
          button(
            "Redo",
            () =>
              setIssues(
                context.editor.redo({ scopeId: context.scopeId }).issues,
              ),
            readOnly || !context.editor.getState().canRedo,
          )}
        {button("Zoom in", () =>
          runtime.current?.touch.setViewport({
            ...viewport,
            scale: Math.min(
              BUILDING_PLAN_ZOOM_LIMITS.max,
              viewport.scale * 1.25,
            ),
          }),
        )}
        {button("Zoom out", () =>
          runtime.current?.touch.setViewport({
            ...viewport,
            scale: Math.max(
              BUILDING_PLAN_ZOOM_LIMITS.min,
              viewport.scale / 1.25,
            ),
          }),
        )}
        {button("Reset view", () =>
          runtime.current?.touch.setViewport({ x: 20, y: 20, scale: 1 }),
        )}
        {button(`Free drag: ${freeCorners ? "on" : "off"}`, () => {
          setFreeCorners(!freeCorners);
          runtime.current?.touch.setFreeCorners(!freeCorners);
        })}
      </View>
      {scene.floors.length > 1 && (
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
          {scene.floors.map((floor, index) =>
            button(
              floor.label,
              () => runtime.current?.controller.setActiveFloor(index),
              Boolean(context),
              index === scene.activeFloorIndex,
            ),
          )}
        </View>
      )}
      <View
        accessibilityLabel="Building plan canvas"
        onLayout={(event) => {
          bounds.current = {
            width: event.nativeEvent.layout.width,
            height: 320,
          };
          setWidth(bounds.current.width);
        }}
        {...responder.panHandlers}
        style={{
          height: 320,
          borderWidth: 1,
          borderColor: theme.color.border,
          backgroundColor: theme.color.background,
          overflow: "hidden",
        }}
      >
        <Svg
          width={width}
          height={320}
          pointerEvents="none"
          viewBox={`0 0 ${width} 320`}
        >
          <G
            transform={`translate(${viewport.x} ${viewport.y}) scale(${viewport.scale})`}
          >
            {scene.rooms.map((room) => (
              <G key={room.id}>
                <Polygon
                  points={room.vertices.map((p) => `${p.x},${p.y}`).join(" ")}
                  fill={room.color}
                  stroke={
                    interaction.selection?.id === room.id
                      ? theme.color.primary
                      : theme.color.border
                  }
                  strokeWidth={2 / viewport.scale}
                />
                <SvgText
                  x={roomLabels.get(room.id).x}
                  y={roomLabels.get(room.id).y}
                  dy={roomLabels.get(room.id).fontSize * 0.35}
                  textAnchor="middle"
                  fontSize={roomLabels.get(room.id).fontSize}
                  fill={theme.color.foreground}
                >
                  {room.displayLabel}
                </SvgText>
              </G>
            ))}
            {scene.wallFootprints && (
              <Path
                d={scene.wallFootprints
                  .flatMap((wall) =>
                    wall.polygons.map(
                      (polygon) =>
                        `M${polygon.map((p) => `${p.x},${p.y}`).join(" L")} Z`,
                    ),
                  )
                  .join(" ")}
                fill={theme.color.foreground}
              />
            )}
            {scene.wallFootprints?.map((wall) => (
              <G key={wall.id}>
                {wall.schematicSegments.map((segment) => (
                  <Polyline
                    key={segment.id}
                    points={segment.points
                      .map((p) => `${p.x},${p.y}`)
                      .join(" ")}
                    fill="none"
                    stroke={theme.color.foreground}
                    strokeDasharray="4 3"
                    strokeWidth={1 / viewport.scale}
                  />
                ))}
              </G>
            ))}
            {scene.walls
              .filter(
                (wall) =>
                  !scene.wallFootprints ||
                  interaction.selection?.id === wall.id,
              )
              .map((wall) => (
                <Polyline
                  key={wall.id}
                  points={wall.points.map((p) => `${p.x},${p.y}`).join(" ")}
                  fill="none"
                  stroke={theme.color.primary}
                  strokeWidth={2 / viewport.scale}
                />
              ))}
            {mode === "select" &&
              !readOnly &&
              (scene.corners || [])
                .filter((corner) => corner.roomId === cornerRoomId)
                .map((corner) => (
                  <Rect
                    key={`corner-${corner.id}`}
                    x={corner.point.x - 4 / viewport.scale}
                    y={corner.point.y - 4 / viewport.scale}
                    width={8 / viewport.scale}
                    height={8 / viewport.scale}
                    fill={theme.color.background}
                    stroke={theme.color.primary}
                    strokeWidth={1.5 / viewport.scale}
                  />
                ))}
            {scene.walls
              .filter((wall) => wall.pinned)
              .map((wall) => (
                <SvgText
                  key={`pin-${wall.id}`}
                  x={(wall.points[0].x + wall.points.at(-1).x) / 2}
                  y={
                    (wall.points[0].y + wall.points.at(-1).y) / 2 -
                    8 / viewport.scale
                  }
                  fontSize={11 / viewport.scale}
                  fill={theme.color.primary}
                >
                  Pinned
                </SvgText>
              ))}
            {mode === "select" && selectedWallLength != null && (
              <SvgText
                x={selectedWall.points[0].x + 6 / viewport.scale}
                y={selectedWall.points[0].y - 6 / viewport.scale}
                fill={theme.color.primary}
                fontSize={11 / viewport.scale}
              >
                0
              </SvgText>
            )}
            {[
              ...(scene.editingCuts || []),
              ...(ghost?.type === "cut" && ghost.placement
                ? [ghost.placement]
                : []),
            ]
              .filter(
                (cut) =>
                  !context ||
                  context.editor.resolveRow(context.path).node.nodeKey !==
                    "rooms" ||
                  cut.roomId ===
                    context.editor.resolveRow(context.path).model.id,
              )
              .map((cut, index) => (
                <Rect
                  key={`cut-${index}`}
                  x={cut.point.x - 4 / viewport.scale}
                  y={cut.point.y - 4 / viewport.scale}
                  width={8 / viewport.scale}
                  height={8 / viewport.scale}
                  fill={theme.color.background}
                  stroke={theme.color.primary}
                  strokeWidth={1.5 / viewport.scale}
                />
              ))}
            {scene.columns.map((column) => {
              const room = scene.rooms.find(
                (room) => room.id === column.roomId,
              );
              const center = point(room, column.centerU, column.centerV);
              return (
                <Rect
                  key={column.id}
                  x={center.x - column.width * 16}
                  y={center.y - column.height * 16}
                  width={column.width * 32}
                  height={column.height * 32}
                  fill={theme.color.primary}
                />
              );
            })}
            {(scene.guides || []).map((guide, index) => (
              <Line
                key={`guide-${index}`}
                x1={guide.from.x}
                y1={guide.from.y}
                x2={guide.to.x}
                y2={guide.to.y}
                stroke={theme.color.primary}
                strokeWidth={1.5 / viewport.scale}
                strokeDasharray="5,4"
              />
            ))}
            {ghost?.type === "cut" && ghost.placement?.guide && (
              <Line
                x1={ghost.placement.guide.from.x}
                y1={ghost.placement.guide.from.y}
                x2={ghost.placement.guide.to.x}
                y2={ghost.placement.guide.to.y}
                stroke={theme.color.primary}
                strokeWidth={1.5 / viewport.scale}
                strokeDasharray="5,4"
              />
            )}
            {scene.beams.map((beam) => {
              const room = scene.rooms.find((room) => room.id === beam.roomId);
              const start = point(room, beam.startU, beam.startV),
                end = point(room, beam.endU, beam.endV);
              return (
                <Line
                  key={beam.id}
                  x1={start.x}
                  y1={start.y}
                  x2={end.x}
                  y2={end.y}
                  stroke={theme.color.primary}
                  strokeWidth={Math.max(3 / viewport.scale, beam.width * 32)}
                />
              );
            })}
            {scene.physicalOpenings?.map((opening) => {
              const color = opening.kind === "doors" ? "#2b8a3e" : "#1c7ed6";
              return opening.polygon.length ? (
                <Polygon
                  key={opening.id}
                  points={opening.polygon.map((p) => `${p.x},${p.y}`).join(" ")}
                  fill={color}
                />
              ) : (
                <Line
                  key={opening.id}
                  x1={opening.points[0].x}
                  y1={opening.points[0].y}
                  x2={opening.points[1].x}
                  y2={opening.points[1].y}
                  stroke={color}
                  strokeWidth={3 / viewport.scale}
                  strokeDasharray="4 3"
                />
              );
            })}
            {ghost?.type === "room" && (
              <Rect
                x={ghost.x}
                y={ghost.y}
                width={ghost.width}
                height={ghost.height}
                fill="none"
                stroke={theme.color.primary}
                strokeDasharray="5 3"
              />
            )}
            {(ghost?.type === "wall" || ghost?.type === "beam") && (
              <Line
                x1={ghost.start.x}
                y1={ghost.start.y}
                x2={ghost.end.x}
                y2={ghost.end.y}
                stroke={theme.color.primary}
                strokeWidth={3 / viewport.scale}
              />
            )}
          </G>
        </Svg>
      </View>
      {selectedRoom && !readOnly && roomScope && (
        <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
          <TextInput
            accessibilityLabel="Room width in metres"
            keyboardType="decimal-pad"
            value={dimensions.width}
            onChangeText={(value) =>
              setDimensions((current) => ({ ...current, width: value }))
            }
            style={{
              minWidth: 64,
              minHeight: 44,
              color: theme.color.foreground,
              borderColor: theme.color.border,
              borderWidth: 1,
              padding: 8,
            }}
          />
          <TextInput
            accessibilityLabel="Room height in metres"
            keyboardType="decimal-pad"
            value={dimensions.height}
            onChangeText={(value) =>
              setDimensions((current) => ({ ...current, height: value }))
            }
            style={{
              minWidth: 64,
              minHeight: 44,
              color: theme.color.foreground,
              borderColor: theme.color.border,
              borderWidth: 1,
              padding: 8,
            }}
          />
          {button("Set dimensions", () =>
            runtime.current?.controller.updateRoom(selectedRoom.id, {
              ...selectedRoom.rect,
              width: Number(dimensions.width.replace(",", ".")) * 32,
              height: Number(dimensions.height.replace(",", ".")) * 32,
            }),
          )}
        </View>
      )}
      {mode === "select" &&
        selectedWallLength != null &&
        !readOnly &&
        context &&
        context.editor.resolveRow(context.path).node.nodeKey === "rooms" && (
          <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
            <TextInput
              accessibilityLabel={`${presentation.t("Split distance")} [${presentation.unitFor()}]`}
              keyboardType="decimal-pad"
              value={cutDistance}
              onChangeText={setCutDistance}
              style={{
                minWidth: 90,
                minHeight: 44,
                color: theme.color.foreground,
                borderColor: theme.color.border,
                borderWidth: 1,
                padding: 8,
              }}
            />
            {button("Split at distance", () =>
              runtime.current?.controller.splitWall(selectedWall.id, {
                offset: presentation.fromDisplayLength(Number(cutDistance.replace(",", "."))),
              }),
            )}
          </View>
        )}
      {mode === "split" && (
        <Text>
          Tap a wall to split it. Select a wall in Select mode to enter an exact
          distance.
        </Text>
      )}
      {mode === "rejoin" && (
        <Text>Tap an editing node to rejoin aligned portions.</Text>
      )}
      {mode === "pin" && (
        <Text>Tap a wall to pin or unpin it, then return to Select.</Text>
      )}
      {issues.length > 0 && (
        <Text accessibilityRole="alert" style={{ color: theme.color.error }}>
          {issues[0].message}
        </Text>
      )}
    </View>
  );
}
