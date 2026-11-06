/** Direct branches have no Line identities, even when their sequence has only one Outcome. */
export const readInteractionLinesFn = <Line>(
	action: readInteractionLinesFn.Branch<Line> | undefined,
): readonly Line[] => (Array.isArray(action) ? action : []);

export namespace readInteractionLinesFn {
	export type Branch<Line> =
		| readonly Line[]
		| {
				readonly type: "sequence";
		  };
}
