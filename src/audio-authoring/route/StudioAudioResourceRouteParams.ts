import type { ParamsOptions } from "@tanstack/react-router";
import { Result } from "effect";
import { decodeRouteIdFn } from "~/application-shell/fn/decodeRouteIdFn";
import { encodeRouteIdFn } from "~/application-shell/fn/encodeRouteIdFn";

/** Music and SFX introduce the same resource identity beside their unencoded section selector. */
export const StudioAudioResourceRouteParams = {
	parse: ({ resourceUid, sectionId }) => ({
		sectionId,
		resourceUid: Result.getOrThrowWith(
			decodeRouteIdFn(resourceUid),
			(message) => new Error(message),
		),
	}),
	stringify: ({ resourceUid, sectionId }) => ({
		sectionId,
		resourceUid: encodeRouteIdFn(resourceUid),
	}),
} satisfies NonNullable<
	ParamsOptions<
		"/$resourceUid/$sectionId",
		{
			resourceUid: string;
			sectionId: string;
		}
	>["params"]
>;
