import { ItemSchema } from "~/item-definition/schema/ItemSchema";

import type { FormValues } from "~/item-authoring/type/FormValues";

/** Removes empty optional artwork slots from the local form representation. */
export const readCanonicalItemArtworkFn = (
	artwork: FormValues["artwork"],
): ItemSchema.Type["artwork"] => {
	const overlay = artwork.default[1];
	return {
		scale: artwork.scale,
		...(artwork.effect === undefined
			? {}
			: {
					effect: artwork.effect,
				}),
		default:
			overlay === ""
				? [
						artwork.default[0],
					]
				: [
						artwork.default[0],
						overlay,
					],
	};
};
