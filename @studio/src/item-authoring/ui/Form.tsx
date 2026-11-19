import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import { useMemo, type PropsWithChildren } from "react";
import { createDraftFn } from "~studio/item-authoring/fn/createDraftFn";
import { FormSession } from "~studio/item-authoring/ui/FormSession";
import { NotFound } from "~studio/item-authoring/ui/NotFound";
import type { OptionalCapability } from "~studio/item-authoring/type/OptionalCapability";
import type { FormSelection } from "~studio/item-authoring/type/FormSelection";
import type { SectionId } from "~studio/item-authoring/type/SectionId";
import { useStudioRetainedSource } from "~studio/authoring-session/ui/useStudioRetainedSource";
import { useStudioProject } from "~studio/authoring-session/ui/useStudioProject";
import { useItemByUid } from "~studio/item-authoring/ui/useItemByUid";

const useDraft = (
	defaultTitle: string | undefined,
	uid: number,
	resourceUid?: number,
): ItemSchema.Type => {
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
		const namedDraft =
			defaultTitle === undefined
				? draft
				: {
						...draft,
						title: defaultTitle,
					};
		return namedDraft;
	}, [
		defaultTitle,
		project.config.materials,
		resourceUid,
		uid,
	]);
};

interface FormProps extends PropsWithChildren, FormSelection {
	readonly defaultTitle?: string;
	readonly enableCapability?: OptionalCapability;
	readonly create?: boolean;
	readonly resourceUid?: number;
	readonly sectionId?: SectionId;
	readonly uid: number;
}

/** Resolves a canonical item by UID or seeds its first local form from create. */
export const Form = ({
	children,
	defaultTitle,
	enableCapability,
	create,
	inputIndex,
	ruleIndex,
	interactionIndex,
	interactionBranch,
	outcomeSetIndex,
	outcomeRollIndex,
	outcomeIndex,
	ruleSetUid,
	conditionUid,
	counterUid,
	intervalUid,
	productionUid,
	resourceUid,
	sectionId = "identity",
	uid,
}: FormProps) => {
	const project = useStudioProject();
	const draft = useDraft(defaultTitle, uid, resourceUid);
	const persistedItem = useItemByUid(uid);
	const existingItem = useStudioRetainedSource(
		JSON.stringify([
			project.projectId,
			"item",
			uid,
		]),
		persistedItem,
	);
	if (existingItem === undefined && create !== true) return <NotFound uid={uid} />;
	const initialItem = existingItem ?? draft;
	const isNew = existingItem === undefined;
	return (
		<FormSession
			key={JSON.stringify([
				project.projectId,
				initialItem.uid,
			])}
			defaultTitle={defaultTitle}
			enableCapability={enableCapability}
			initialItem={initialItem}
			isNew={isNew}
			create={create}
			inputIndex={inputIndex}
			ruleIndex={ruleIndex}
			interactionIndex={interactionIndex}
			interactionBranch={interactionBranch}
			outcomeSetIndex={outcomeSetIndex}
			outcomeRollIndex={outcomeRollIndex}
			outcomeIndex={outcomeIndex}
			ruleSetUid={ruleSetUid}
			conditionUid={conditionUid}
			counterUid={counterUid}
			intervalUid={intervalUid}
			productionUid={productionUid}
			resourceUid={resourceUid}
			sectionId={sectionId}
		>
			{children}
		</FormSession>
	);
};
