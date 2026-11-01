import { createConstantConditionDefinitionsFn } from "~/condition/fn/createConstantConditionDefinitionsFn";
import type { MaterialSchema } from "~/artwork-material/schema/MaterialSchema";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";

interface CreateDraftFnProps {
	readonly materials: readonly MaterialSchema.Type[];
	readonly sourceArtworkUid?: string;
	readonly uid: string;
}

/** Seeds shared Item defaults; explicit Artwork never selects an unrelated Material. */
export const createDraftFn = ({
	materials,
	sourceArtworkUid,
	uid,
}: CreateDraftFnProps): ItemSchema.Type => {
	const material =
		sourceArtworkUid === undefined
			? materials[0]
			: materials.find(({ artworkUid }) => artworkUid === sourceArtworkUid);
	return {
		...createConstantConditionDefinitionsFn(),
		influences: [],
		uid,
		title: "",
		ui: "simple-production",
		trigger: "open",
		progress: "default",
		artwork: {
			scale: 1,
			materialUid: material?.uid ?? "",
		},
		lines: [],
	};
};
