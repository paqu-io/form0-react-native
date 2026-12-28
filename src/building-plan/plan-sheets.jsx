/**
 * The sheets that come up over an entry's plan beside its fields': what "Show" offers and the plan's
 * issues, one at a time.
 */
import React, { useState } from 'react';
import { PlanIssueSheet } from './plan-issue-list.jsx';
import { PlanShowSheet } from './plan-show.jsx';

/**
 * @param {object} options
 * @param {{ height: number } | null} options.place the entry's part of the screen
 * @param {number} options.strip what the fields leave of the plan: these leave as much
 * @param {boolean} options.overFields the fields are up, or the entry is its fields
 * @returns {{ height: number, showing: boolean, setShowing: (on: boolean) => void, place: object }}
 *   `height`: how high the one that is up stands, 0 when none is
 */
export function usePlanSheets({ place, strip, overFields }) {
  const [showing, setShowing] = useState(false);
  const [height, setHeight] = useState(0);
  const most = place ? place.height - strip : 0;
  return { height, showing, setShowing, place: { most, overFields, onHeight: setHeight } };
}

/** @param {{ sheets: object, offers: object, issues: object }} props `issues`: their list's */
export function PlanSheets({ sheets, offers, issues }) {
  const { showing, setShowing, place } = sheets;
  return (
    <>
      <PlanShowSheet
        offers={offers}
        visible={showing}
        place={place}
        onClose={() => setShowing(false)}
      />
      <PlanIssueSheet {...issues} place={place} />
    </>
  );
}
