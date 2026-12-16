/**
 * What an open plan question names, drawn over mobile's plan (G34, 2026-12-15), as web's: kept by
 * the edit, a light primary fill under a primary outline; removed, a light error fill under a
 * dashed error outline, where it was; each with its name as the question writes it in a pill of
 * the same colour off the outline's edge.
 */
import React from "react";
import { G, Polygon, Rect, Text as SvgText } from "react-native-svg";
import { questionPill } from "./question-view.js";

const points = (polygon) => polygon.map((p) => `${p.x},${p.y}`).join(" ");

/**
 * @param {{ marks: Array<object>, scale: number, theme: object }} props `marks`: the controller's
 *   `question.marks`, in the canvas's units
 */
export function QuestionMarks({ marks, scale, theme }) {
  if (!marks?.length) return null;
  const colour = (mark) =>
    mark.state === "removed" ? theme.color.error : theme.color.primary;
  return (
    <G>
      {marks.map((mark) => (
        <G key={`${mark.kind}:${mark.id}`}>
          {mark.polygons.map((polygon, index) => (
            <G key={index}>
              {/* Opaque light fill: the background, then the colour faint over it. */}
              <Polygon points={points(polygon)} fill={theme.color.background} />
              <Polygon
                points={points(polygon)}
                fill={colour(mark)}
                fillOpacity={mark.state === "removed" ? 0.13 : 0.16}
                stroke={colour(mark)}
                strokeWidth={2 / scale}
                strokeLinejoin="round"
                strokeDasharray={
                  mark.state === "removed"
                    ? `${6 / scale} ${4 / scale}`
                    : undefined
                }
              />
            </G>
          ))}
        </G>
      ))}
      {marks
        .filter((mark) => mark.label)
        .map((mark) => {
          const pill = questionPill(mark, scale);
          return (
            <G key={`pill:${mark.kind}:${mark.id}`}>
              <Rect
                x={pill.x}
                y={pill.y}
                width={pill.width}
                height={pill.height}
                rx={pill.height / 2}
                fill={colour(mark)}
              />
              <SvgText
                x={pill.centre.x}
                y={pill.centre.y + 4 / scale}
                fontSize={12 / scale}
                fontWeight="600"
                textAnchor="middle"
                fill={theme.color.background}
              >
                {mark.label}
              </SvgText>
            </G>
          );
        })}
    </G>
  );
}
