/**
 * The icons of the plan's actions (`panel` report's ids), the web toolbar's: lucide's, and four it
 * has no match for, drawn on its 24-unit grid (form0-react `toolbar/plan-icons.jsx`).
 */
import {
  ArrowLeftRight,
  ArrowUpDown,
  DoorOpen,
  Grid2X2,
  LogIn,
  MousePointer2,
  Pin,
  PinOff,
  Scissors,
  SlidersHorizontal,
  Square,
  Trash2,
  icon,
} from '../icons.js';

const WallIcon = icon('wall', ['M3 7.5h18v9H3z', 'M9 7.5l-6 6', 'M16 7.5l-9 9', 'M21 9.5l-7 7']);
const ColumnIcon = icon('column', ['M5 5h14v14H5z', 'M5 5l14 14', 'M19 5 5 19']);
const BeamIcon = icon('beam', ['M2 7.5h20', 'M2 16.5h20', 'M5 7.5v9', 'M19 7.5v9']);
const RejoinIcon = icon('rejoin', ['M2 12h7', 'M15 12h7', 'M9 6v12', 'M15 6v12']);

export const ACTION_ICONS = {
  select: MousePointer2,
  room: Square,
  wall: WallIcon,
  column: ColumnIcon,
  beam: BeamIcon,
  door: DoorOpen,
  window: Grid2X2,
  split: Scissors,
  rejoin: RejoinIcon,
  pin: Pin,
  unpin: PinOff,
  flipHinge: ArrowLeftRight,
  flipSwing: ArrowUpDown,
  open: LogIn,
  remove: Trash2,
  details: SlidersHorizontal,
};
