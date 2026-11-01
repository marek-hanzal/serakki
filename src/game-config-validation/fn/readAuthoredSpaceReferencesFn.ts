import type { SpaceSchema } from "~/space/schema/SpaceSchema";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";

export namespace readAuthoredSpaceReferencesFn {
	export interface Reference {
		readonly spaceUid: string;
		readonly path: Array<string | number>;
	}
}

/** Every authored Space reference inside an Item or Space, preserving its exact config path. */
export const readAuthoredSpaceReferencesFn = (
	owner: ItemSchema.Type | SpaceSchema.Type,
): readonly readAuthoredSpaceReferencesFn.Reference[] => {
	const references: readAuthoredSpaceReferencesFn.Reference[] = [];
	const visitFn = (value: unknown, path: Array<string | number>): void => {
		if (Array.isArray(value)) {
			value.forEach((entry, index) =>
				visitFn(entry, [
					...path,
					index,
				]),
			);
			return;
		}
		if (value === null || typeof value !== "object") return;
		for (const [key, entry] of Object.entries(value)) {
			if ((key === "spaceUid" || key === "targetSpaceUid") && typeof entry === "string")
				references.push({
					spaceUid: entry,
					path: [
						...path,
						key,
					],
				});
			else
				visitFn(entry, [
					...path,
					key,
				]);
		}
	};
	visitFn(owner, []);
	return references;
};
