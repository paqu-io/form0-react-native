/**
 * The sheet with an entry's fields, over its plan: down, where only the panel shows, or up to the
 * strip of the plan left in sight. It is there only while up or on its way, and its fields come
 * right after it, so that a finger that pulls it up doesn't wait for them; or they stay, where the
 * entry is its fields first (`keeps`), to be found again where they were left.
 *
 * It goes up and down on the screen's own thread, whatever its fields are doing. Pulled down, it is
 * moved by a second value from here, as the form's other sheets (`use-sheet-drag.js`).
 */
import { startTransition, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Animated, Easing, PanResponder, Platform } from 'react-native';
import { endTyping } from '../keyboard-dismiss.js';
import { isPull } from '../sheet-drag.js';
import { pulledDown, pulledTo, pulledUp, staysRaised } from './sheet-pull.js';

const MOVE_MS = 240;
const BACK_MS = 180;
const EASE = Easing.out(Easing.cubic);

/**
 * @param {object} options
 * @param {number} options.travel the sheet's way from down to up, in points
 * @param {boolean} options.startsRaised
 * @param {boolean} [options.keeps] down, its fields are still there, out of sight
 * @param {boolean} options.setAside down for now: a question is asked on the plan
 * @param {() => boolean} options.lessMotion
 * @param {(() => void) | null} options.onPull what pulling the panel up does instead, if anything
 * @param {boolean} options.typing the keyboard is up: a drag of the fields puts it away first
 */
export function useRaisedSheet(options) {
  const { travel, startsRaised, setAside, lessMotion } = options;
  const [raised, setRaised] = useState(startsRaised);
  const [there, setThere] = useState(startsRaised);
  const [filled, setFilled] = useState(startsRaised);
  const position = useRef(new Animated.Value(startsRaised ? 1 : 0)).current;
  // How far under its place a finger has pulled it, in points.
  const drag = useRef(new Animated.Value(0)).current;
  const host = useRef(null);
  host.current = { ...options, filled };
  const waiting = useRef([]);
  const goal = raised && !setAside ? 1 : 0;
  // Kept here too, as they are before the next drawing: whether it is to be up, where it is or is
  // going (the animation runs on the screen's own thread), and whether it got there.
  const wanted = useRef(startsRaised);
  const at = useRef(goal);
  const settled = useRef(true);

  // What waited for the fields: one of them brought into view, a section scrolled to.
  const serve = useCallback(() => {
    if (!host.current.filled || !settled.current || at.current !== 1) return;
    waiting.current.splice(0).forEach((then) => then());
  }, []);

  const moveTo = useCallback(
    (to) => {
      at.current = to;
      settled.current = false;
      const arrived = () => {
        settled.current = true;
        if (to === 0 && !wanted.current && !host.current.keeps) setThere(false);
        serve();
      };
      position.stopAnimation();
      if (to === 1) drag.setValue(0);
      if (lessMotion()) {
        position.setValue(to);
        arrived();
        return;
      }
      Animated.timing(position, {
        toValue: to,
        duration: MOVE_MS,
        easing: EASE,
        useNativeDriver: true,
      }).start(({ finished } = {}) => finished !== false && arrived());
    },
    [position, drag, lessMotion, serve]
  );

  useEffect(() => {
    if (at.current !== goal) moveTo(goal);
  }, [goal, moveTo]);

  useEffect(() => {
    if (there) startTransition(() => setFilled(true));
    else setFilled(false);
  }, [there]);

  useEffect(() => {
    if (filled) serve();
  }, [filled, serve]);

  const want = useCallback((up) => {
    wanted.current = up;
    if (up) setThere(true);
    else {
      waiting.current = [];
      endTyping();
    }
    setRaised(up);
  }, []);

  const raise = useCallback(
    (then = null) => {
      if (then) waiting.current.push(then);
      want(true);
      serve();
    },
    [want, serve]
  );
  const lower = useCallback(() => want(false), [want]);
  /** Whether it is where it is to be: also before it has set out, right after it was asked to. */
  const isStill = useCallback(
    () => settled.current && at.current === (wanted.current && !host.current.setAside ? 1 : 0),
    []
  );

  // The fields' list: whether it is at its top, where a drag down pulls the sheet instead. On iOS
  // the system scrolls whatever is asked here, and the list tells when it was let go.
  const atTop = useRef(true);
  const list = useMemo(
    () => ({
      atTop,
      onPulledDown: () => !host.current.typing && want(false),
    }),
    [want]
  );

  const { handlePull, pull, listPull } = useMemo(() => {
    let from = 0;
    let instead = false;
    // Up, it is pulled down from its place; down or on its way, it goes where the finger is.
    let isUp = false;
    const goBack = () => {
      if (!isUp) return moveTo(from > 0.5 ? 1 : 0);
      const back = () => {
        settled.current = true;
        serve();
      };
      if (lessMotion()) {
        drag.setValue(0);
        return back();
      }
      const way = { toValue: 0, duration: BACK_MS, easing: EASE, useNativeDriver: false };
      Animated.timing(drag, way).start(({ finished } = {}) => finished !== false && back());
    };
    const release = (_event, { dy, vy }) => {
      if (instead) {
        if (pulledUp({ dy, vy })) host.current.onPull?.();
        return;
      }
      const { travel: whole } = host.current;
      const now = isUp ? 1 - pulledDown({ dy, travel: whole }) / (whole || 1) : at.current;
      const up = staysRaised({ from, raised: now, vy });
      want(up);
      if (up && isUp) goBack();
      else moveTo(up ? 1 : 0);
    };
    const pullsList = (event, move) =>
      Platform.OS !== 'ios' &&
      atTop.current &&
      !host.current.typing &&
      move.dy > 0 &&
      isPull(event, move);
    const follow = {
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: () => {
        instead = Boolean(host.current.onPull) && !wanted.current;
        if (instead) return;
        from = at.current;
        isUp = wanted.current && from === 1 && settled.current;
        settled.current = false;
        if (!isUp) position.stopAnimation();
        setThere(true);
      },
      onPanResponderMove: (_event, { dy }) => {
        if (instead) return;
        const { travel: whole } = host.current;
        if (isUp) return drag.setValue(pulledDown({ dy, travel: whole }));
        at.current = pulledTo({ from, dy, travel: whole });
        position.setValue(at.current);
      },
      onPanResponderRelease: release,
      // Taken away by the system: not let go by the user.
      onPanResponderTerminate: () => !instead && goBack(),
    };
    const when = (asks, more) =>
      PanResponder.create({
        ...follow,
        ...more,
        onMoveShouldSetPanResponderCapture: asks,
        onMoveShouldSetPanResponder: asks,
      }).panHandlers;
    return {
      // Nothing to press on it: the sheet follows from the first point of the finger's way.
      handlePull: when(isPull, { onStartShouldSetPanResponder: () => true }),
      pull: when(isPull),
      listPull: when(pullsList),
    };
  }, [moveTo, position, drag, lessMotion, serve, want]);

  const style = useMemo(
    () => ({
      // It comes out of the panel, which is under it.
      opacity: position.interpolate({
        inputRange: [0, 0.12, 1],
        outputRange: [0, 1, 1],
      }),
      transform: [
        { translateY: position.interpolate({ inputRange: [0, 1], outputRange: [travel, 0] }) },
      ],
    }),
    [position, travel]
  );

  const dragStyle = useMemo(() => ({ transform: [{ translateY: drag }] }), [drag]);

  return {
    ...{ raised, there, filled, raise, lower, isStill, list },
    ...{ handlePull, pull, listPull, style, dragStyle },
  };
}
