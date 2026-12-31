/** The name and the look, each in one place. */
export const NAME = 'Workterm';
/** Jobs asked for at a time. */
export const PAGE = 50;
export const DESIGNS = ['daylight', 'timetable', 'evening'] as const;
export type Design = (typeof DESIGNS)[number];
export const DESIGN: Design = 'daylight';
export const MODES = ['auto', 'light', 'dark'] as const;
export type Mode = (typeof MODES)[number];
