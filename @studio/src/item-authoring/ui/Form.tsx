import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import { useMemo, type PropsWithChildren } from "react";
import { createDraftFn } from "~studio/item-authoring/fn/createDraftFn";
import { FormSession } from "~studio/item-authoring/ui/FormSession";
import { NotFound } from "~studio/item-authoring/ui/NotFound";
import type { OptionalCapability } from "~studio/item-authoring/type/OptionalCapability";
import type { FormSelection } from "~studio/item-authoring/type/FormSelection";
import type { ItemFormSeed } from "~studio/item-authoring/type/ItemFormSeed";
import type { SectionId } from "~studio/item-authoring/type/SectionId";
import { useStudioRetainedSource } from "~studio/authoring-session/ui/useStudioRetainedSource";
import { useStudioProject } from "~studio/authoring-session/ui/useStudioProject";

const useDraft = ({ defaultTitle, resourceUid }: ItemFormSeed, uid: number): ItemSchema.Type => {
	const project = useStudioProject();
	return useMemo(() => {
		const material =
			resourceUid === undefined
				? undefined
				: project.config.materials.find(({ artworkUid }) => artworkUid === resourceUid);
		const draft = createDraftFn({
			materialUid: material?.uid,
			uid,
		});
		return defaultTitle === undefined
			? draft
			: {
					...draft,
					title: defaultTitle,
				};
	}, [
		defaultTitle,
		project.config.materials,
		resourceUid,
		uid,
	]);
};

interface FormProps extends PropsWithChildren {
	readonly enableCapability?: OptionalCapability;
	readonly seed: ItemFormSeed;
	readonly selection: FormSelection;
	readonly sectionId?: SectionId;
	readonly uid: number;
}

/** Resolves a canonical item by UID or seeds its first local form from create. */
export const Form = ({
	children,
	enableCapability,
	seed,
	selection,
	sectionId = "identity",
	uid,
}: FormProps) => {
	const project = useStudioProject();
	const draft = useDraft(seed, uid);
	const persistedItem = project.config.itemById.get(uid);
	const existingItem = useStudioRetainedSource(
		JSON.stringify([
			project.projectId,
			"item",
			uid,
		]),
		persistedItem,
	);
	if (existingItem === undefined && seed.create !== true) return <NotFound uid={uid} />;
	const initialItem = existingItem ?? draft;
	return (
		<FormSession
			key={JSON.stringify([
				project.projectId,
				initialItem.uid,
			])}
			enableCapability={enableCapability}
			initialItem={initialItem}
			isNew={existingItem === undefined}
			seed={seed}
			selection={selection}
			sectionId={sectionId}
		>
			{children}
		</FormSession>
	);
};
