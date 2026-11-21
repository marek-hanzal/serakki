/**
 * One change to a preferences snapshot. An absent field, or an absent entry of an object field such
 * as a sound channel or graphics setting, keeps its stored value; a patch never resets another choice.
 */
export type PreferencesPatch<Snapshot> = {
	readonly [Key in keyof Snapshot]?: Snapshot[Key] extends object
		? Partial<Snapshot[Key]>
		: Snapshot[Key];
};
