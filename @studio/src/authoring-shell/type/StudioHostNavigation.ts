/** Studio owns leave admission and its lifetime; the host retains both through final navigation. */
export interface StudioHostNavigation {
	readonly leaveFn: (signal: AbortSignal) => Promise<void>;
}
