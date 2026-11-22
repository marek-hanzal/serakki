import type { ProjectPayloadSchema } from "~studio/project-authoring/schema/ProjectPayloadSchema";
import { equalProjectValueFn } from "~studio/project-authoring/fn/equalProjectValueFn";
import type { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";

export namespace prepareProjectConfigFn {
	export interface Props {
		readonly candidate: GameConfigSchema.Type;
		readonly project: Pick<ProjectPayloadSchema.Type, "config">;
	}
}

/**
 * Caller-side normalization of a complete config before its repository write: an edited blank
 * introduction clears the letter, and unchanged metadata stays exactly as accepted. Reference
 * admission belongs to the repository write gate (`admitProjectConfigFx`).
 */
export const prepareProjectConfigFn = ({
	candidate,
	project,
}: prepareProjectConfigFn.Props): GameConfigSchema.Type =>
	candidate.meta.introduction?.trim().length === 0 &&
	!equalProjectValueFn(candidate.meta, project.config.meta)
		? {
				...candidate,
				meta: {
					...candidate.meta,
					introduction: undefined,
				},
			}
		: candidate;
