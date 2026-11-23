/** Studio owns leave admission; the host performs only the final navigation out of Studio. */
export interface StudioHostNavigation {
	readonly leaveFn: () => Promise<void>;
}
