import type { StartSchema } from "~/game-start/schema/StartSchema";

/** Assigns exactly one template to the selected initial space and retains numeric space order. */
export const assignProjectSpaceTemplateFn = (
	spaces: ReadonlyArray<StartSchema.Type["spaces"][number]>,
	space: number,
	templateUid: string | undefined,
): StartSchema.Type["spaces"] =>
	[
		...spaces.filter((entry) => entry.space !== space),
		...(templateUid === undefined
			? []
			: [
					{
						space,
						templateUid,
					},
				]),
	].sort((left, right) => left.space - right.space);
