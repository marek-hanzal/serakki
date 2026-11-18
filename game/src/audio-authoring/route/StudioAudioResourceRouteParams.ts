import { IdKeySchema } from "~/game-value/schema/IdKeySchema";
import type { ParamsOptions } from "@tanstack/react-router";

/** Music and SFX introduce the same resource identity beside their unencoded section selector. */
export const StudioAudioResourceRouteParams = {
	parse: ({ resourceUid, sectionId }) => ({
		sectionId,
		resourceUid: IdKeySchema.parse(resourceUid),
	}),
	stringify: ({ resourceUid, sectionId }) => ({
		sectionId,
		resourceUid: String(resourceUid),
	}),
} satisfies NonNullable<
	ParamsOptions<
		"/$resourceUid/$sectionId",
		{
			resourceUid: number;
			sectionId: string;
		}
	>["params"]
>;
