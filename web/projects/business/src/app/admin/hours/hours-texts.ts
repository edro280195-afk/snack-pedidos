import { ClockRange, describeOpenings } from 'shared';
import { SpecialDay, WeekdayHours } from '../../api/types';

export const rangesOf = (week: readonly WeekdayHours[], weekday: number): readonly ClockRange[] =>
  week
    .filter((hours) => hours.weekday === weekday)
    .map(({ opensAt, closesAt }) => ({ opensAt, closesAt }));

export const describeSpecialDay = ({ opensAt, closesAt }: SpecialDay): string =>
  describeOpenings(opensAt === null || closesAt === null ? [] : [{ opensAt, closesAt }]);
