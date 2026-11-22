/**
 * One renderer change to a preferences snapshot. An absent field, or an absent entry of an object
 * field such as a sound channel or graphics setting, keeps its stored value; a patch never resets
 * another choice. It never carries `windowMode`, which only Electron main writes.
 */
export type PreferencesPatch<Snapshot> = {
	readonly [Key in Exclude<keyof Snapshot, "windowMode">]?: Snapshot[Key] extends object
		? Partial<Snapshot[Key]>
		: Snapshot[Key];
};
