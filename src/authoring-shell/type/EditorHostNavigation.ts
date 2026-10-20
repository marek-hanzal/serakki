/** Editor owns leave admission and its lifetime; the host retains both through final navigation. */
export interface EditorHostNavigation {
	readonly leaveFn: (reason: "exit" | "back", signal: AbortSignal) => Promise<void>;
}
