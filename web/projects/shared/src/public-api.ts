export { OFFLINE_PERMISSIONS } from './lib/access/offline-permissions';
export type { DeviceRole, Permission, StaffRole } from './lib/access/roles';
export { APP_NAME } from './lib/app-name';
export { Brand } from './lib/brand/brand';
export {
  describeClockRange,
  describeLength,
  describeOpenings,
  formatClock,
  minutesBetween,
  WEEK,
} from './lib/format/clock';
export type { ClockRange } from './lib/format/clock';
export {
  formatDuration,
  formatMoney,
  formatDateTime,
  formatTime,
  monthName,
  weekdayName,
} from './lib/format/format';
export { openingText } from './lib/format/opening-text';
export type { Opening } from './lib/format/opening-text';
export { Icon } from './lib/icon/icon';
export type { IconName } from './lib/icon/icons';
export { MapCanvas } from './lib/map/map';
export { mapUrl, readMapPoint, round } from './lib/map/map-point';
export type { MapPoint } from './lib/map/map-point';
export { OPEN_MAP } from './lib/map/open-map';
export type { LiveMap, MapArea, MapPin, MapSetup, MapView } from './lib/map/open-map';
export { groupsOf, priceOf } from './lib/menu/menu';
export {
  defaultChoice,
  isFull,
  quickChoice,
  readChoice,
  toggleOption,
} from './lib/menu/option-choice';
export { OptionPicker } from './lib/menu/option-picker';
export { DRAWINGS, drawingFor, flavorOf } from './lib/product-photo/drawings';
export type { Drawing } from './lib/product-photo/drawings';
export { QrCode } from './lib/qr/qr-code';
export { feelTouches } from './lib/ui/touch-feel';
export { PHOTO_WIDTHS, ProductPhoto } from './lib/product-photo/product-photo';
export { applyCommand } from './lib/sales/apply-command';
export { cleanText } from './lib/sales/text';
export type { CommandOutcome } from './lib/sales/apply-command';
export { workedMinutes, workingSince } from './lib/sales/attendance-rules';
export { expectedTotals, sameTotals } from './lib/sales/cash-rules';
export type { DayTotals } from './lib/sales/cash-rules';
export { COMMAND_RULES } from './lib/sales/commands';
export type * from './lib/sales/commands';
export { dayLabel, localDate } from './lib/sales/day-label';
export { expectedForDay, findCloseBlocker, hasCashFor } from './lib/sales/day-rules';
export { mergeChanges } from './lib/sales/merge-changes';
export {
  isPositiveAmount,
  isValidAmount,
  subtractMoney,
  sumMoney,
  unitPrice,
} from './lib/sales/money';
export { formatPhone, readPhone } from './lib/phone-number';
export { describeOptions, isActive, isPastUndo, optionLabel } from './lib/sales/order-rules';
export { OrderNumberPipe } from './lib/sales/order-number.pipe';
export { compareArrival, countAhead, nextFolio, orderNumber } from './lib/sales/queue-rules';
export { REJECTIONS } from './lib/sales/rejections';
export type { RejectionCode } from './lib/sales/rejections';
export type * from './lib/sales/state';
export { copyText } from './lib/ui/copy-text';
export { Help } from './lib/ui/help';
export { keepAwake } from './lib/ui/keep-awake';
export { playMelody } from './lib/ui/melody';
export type { Note } from './lib/ui/melody';
export { Sheet } from './lib/ui/sheet';
