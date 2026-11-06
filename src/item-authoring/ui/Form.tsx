import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import { useMemo, type PropsWithChildren } from "react";
import { createDraftFn } from "~/item-authoring/fn/createDraftFn";
import { FormSession } from "~/item-authoring/ui/FormSession";
import { NotFound } from "~/item-authoring/ui/NotFound";
import type { OptionalCapability } from "~/item-authoring/type/OptionalCapability";
import type { FormSelection } from "~/item-authoring/type/FormSelection";
import type { SectionId } from "~/item-authoring/type/SectionId";
import { useStudioRetainedSource } from "~/authoring-session/ui/useStudioRetainedSource";
import { useStudioProject } from "~/authoring-session/ui/useStudioProject";
import { useItemByUid } from "~/item-authoring/ui/useItemByUid";

const useDraft = (
	defaultTitle: string | undefined,
	uid: string,
	resourceUid?: string,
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
	readonly resourceUid?: string;
	readonly sectionId?: SectionId;
	readonly uid: string;
}

/** Resolves a canonical item by UID or seeds its first local form from create. */
export const Form = ({
	children,
	defaultTitle,
	enableCapability,
	create,
	inputIndex,
	ruleIndex,
	whenIndex,
	interactionIndex,
	interactionBranch,
	outcomeSetIndex,
	outcomeRollIndex,
	outcomeIndex,
	lineUid,
	ruleSetUid,
	conditionUid,
	counterUid,
	counterBound,
	reactionUid,
	influenceUid,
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
			key={initialItem.uid}
			defaultTitle={defaultTitle}
			enableCapability={enableCapability}
			initialItem={initialItem}
			isNew={isNew}
			create={create}
			inputIndex={inputIndex}
			ruleIndex={ruleIndex}
			whenIndex={whenIndex}
			interactionIndex={interactionIndex}
			interactionBranch={interactionBranch}
			outcomeSetIndex={outcomeSetIndex}
			outcomeRollIndex={outcomeRollIndex}
			outcomeIndex={outcomeIndex}
			lineUid={lineUid}
			ruleSetUid={ruleSetUid}
			conditionUid={conditionUid}
			counterUid={counterUid}
			counterBound={counterBound}
			reactionUid={reactionUid}
			influenceUid={influenceUid}
			productionUid={productionUid}
			resourceUid={resourceUid}
			sectionId={sectionId}
		>
			{children}
		</FormSession>
	);
};
