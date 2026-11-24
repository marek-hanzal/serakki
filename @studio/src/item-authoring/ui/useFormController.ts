import { type RefObject, useCallback, useMemo, useRef, useState } from "react";
import { match, P } from "ts-pattern";
import { serializeGameConfigFn } from "~/game-config/fn/serializeGameConfigFn";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import { RendererRuntime } from "~/renderer/service/RendererRuntime";
import { useStudioCatalogEntryDraft } from "~studio/authoring-session/ui/useStudioCatalogEntryDraft";
import { useStudioProject } from "~studio/authoring-session/ui/useStudioProject";
import { useStudioUidCreation } from "~studio/authoring-session/ui/useStudioUidCreation";
import { useStudioShellNavigation } from "~studio/authoring-shell/ui/useStudioShellNavigation";
import { formatDiagnosticPathFn } from "~studio/game-config-diagnostic/fn/formatDiagnosticPathFn";
import { prepareItemForSaveFn } from "~studio/item-authoring/fn/prepareItemForSaveFn";
import { readSectionForPathFn } from "~studio/item-authoring/fn/readSectionForPathFn";
import { createFormSchema } from "~studio/item-authoring/schema/createFormSchema";
import type { FormSelection } from "~studio/item-authoring/type/FormSelection";
import type { FormValues } from "~studio/item-authoring/type/FormValues";
import type { ItemDetailSearch } from "~studio/item-authoring/type/ItemDetailSearch";
import type { ItemFormSeed } from "~studio/item-authoring/type/ItemFormSeed";
import type { OptionalCapability } from "~studio/item-authoring/type/OptionalCapability";
import type { SectionId } from "~studio/item-authoring/type/SectionId";
import { useCapabilitySeeding } from "~studio/item-authoring/ui/useCapabilitySeeding";
import { useItemFormNavigation } from "~studio/item-authoring/ui/useItemFormNavigation";
import { ProjectOperationError } from "~studio/project-authoring/error/ProjectOperationError";
import type { ProjectPayloadSchema } from "~studio/project-authoring/schema/ProjectPayloadSchema";
import { revealStudioInvalidFieldFx } from "~studio/studio-control/fx/revealStudioInvalidFieldFx";
import type { StudioFormValidationIssue } from "~studio/studio-control/type/StudioFormValidationIssue";

export namespace useFormController {
	export interface Props {
		readonly enableCapability?: OptionalCapability;
		readonly initialItem: ItemSchema.Type;
		readonly isNew: boolean;
		readonly sectionId: SectionId;
		readonly seed: ItemFormSeed;
		readonly selection: FormSelection;
	}
	export interface Output extends useStudioCatalogEntryDraft.State, useCapabilitySeeding.Output {
		readonly rootRef: RefObject<HTMLElement | null>;
		readonly project: ProjectPayloadSchema.Type;
		readonly value: FormValues;
		/** The currently accepted Item, or the create seed. */
		readonly saved: FormValues;
		readonly validationIssues: ReadonlyArray<StudioFormValidationIssue>;
		readonly submission: useStudioCatalogEntryDraft.Submission;
		readonly editFn: (change: Partial<Omit<FormValues, "uid">>) => void;
		readonly updateFn: (update: (current: FormValues) => FormValues) => void;
		/** The View search a return carries, including the entry open in this section. */
		readonly detailSearch: ItemDetailSearch;
		/** Records the collection entry the author has open in the current section. */
		readonly selectEntryFn: (entryUid: number) => void;
	}
}

const readFormValuesFn = (item: ItemSchema.Type): FormValues => ({
	...item,
	counters: item.counters ?? [],
	description: item.description ?? "",
	keywords: item.keywords ?? "",
});

/** Owns one Item draft on the shared catalogue lifetime, shared by all item section leaves. */
export const useFormController = ({
	enableCapability,
	initialItem,
	isNew: routedNew,
	sectionId,
	seed,
	selection,
}: useFormController.Props): useFormController.Output => {
	const project = useStudioProject();
	const creation = useStudioUidCreation();
	const shell = useStudioShellNavigation();
	const rootRef = useRef<HTMLElement>(null);
	const uid = initialItem.uid;
	// A foreign publication of this UID cannot turn the original create intent into an update.
	const [isNew] = useState(routedNew);
	// The entry last opened, scoped to its section: a return from another section names no entry.
	const [entry, setEntryFn] = useState<{
		readonly sectionId: SectionId;
		readonly uid: number;
	}>();
	// Stable per section: open entries record themselves from an effect.
	const selectEntryFn = useCallback(
		(entryUid: number) =>
			setEntryFn((current) =>
				current?.sectionId === sectionId && current.uid === entryUid
					? current
					: {
							sectionId,
							uid: entryUid,
						},
			),
		[
			sectionId,
		],
	);
	const navigation = useItemFormNavigation({
		projectId: project.projectId,
		item: initialItem,
		isNew,
		sectionId,
		seed,
		selection,
		entryUid: entry?.sectionId === sectionId ? entry.uid : undefined,
	});
	const fallback = useMemo(
		() => readFormValuesFn(initialItem),
		[
			initialItem,
		],
	);
	const definition = project.config.itemById.get(uid);
	const canonical = useMemo(
		() => (definition === undefined ? undefined : readFormValuesFn(definition)),
		[
			definition,
		],
	);
	const readDefinitionFn = useCallback(
		(current: ProjectPayloadSchema.Type) => {
			const item = current.config.itemById.get(uid);
			if (item === undefined) return undefined;
			return item === definition ? canonical : readFormValuesFn(item);
		},
		[
			uid,
			definition,
			canonical,
		],
	);
	const schema = useMemo(
		() => createFormSchema(project.config),
		[
			project.config,
		],
	);
	// The write rechecks the parsed Item against the fresh config it replaces.
	const replaceConfigFn = useCallback(
		(current: ProjectPayloadSchema.Type, replacement: ItemSchema.Type | undefined) => {
			const itemById = new Map(current.config.itemById);
			if (replacement === undefined) itemById.delete(uid);
			else {
				const prepared = prepareItemForSaveFn({
					candidate: replacement,
					config: current.config,
				});
				if (!prepared.success) {
					const issue = prepared.issues[0];
					throw new ProjectOperationError({
						reason: "invalid-item",
						message:
							issue === undefined
								? "The Item is invalid."
								: `${formatDiagnosticPathFn(issue.path)}: ${issue.message}`,
					});
				}
				itemById.set(uid, prepared.item);
			}
			return serializeGameConfigFn({
				...current.config,
				itemById,
			});
		},
		[
			uid,
		],
	);
	// Reveal belongs to the failed Save that requested it while its issues still stand unedited.
	const submissionRef = useRef<useStudioCatalogEntryDraft.Submission>(undefined);
	const { openInvalidSectionFn } = navigation;
	const onInvalidSaveFn = useCallback(
		async (submission: useStudioCatalogEntryDraft.Submission, value: FormValues) => {
			const issue = submission.issues[0];
			if (issue === undefined) return;
			const section = readSectionForPathFn(issue.path, value);
			await openInvalidSectionFn(
				section,
				issue.path,
				match(issue.path)
					.with(
						[
							"conditions",
							P.select(P.number),
							...P.array(),
						],
						(index) => value.conditions[index]?.uid,
					)
					.otherwise(() => undefined),
			);
			RendererRuntime.runFork(
				revealStudioInvalidFieldFx({
					readRootFn: () => rootRef.current,
					isCurrentFn: (root) =>
						submissionRef.current?.issues === submission.issues &&
						shell.canNavigateFn() &&
						root.dataset.uiItemSection === section,
				}),
			);
		},
		[
			openInvalidSectionFn,
			shell.canNavigateFn,
		],
	);
	const draft = useStudioCatalogEntryDraft<FormValues, ItemSchema.Type>({
		commandName: "item",
		uid,
		isNew,
		fallback,
		schema,
		readDefinitionFn,
		replaceConfigFn,
		listLocation: navigation.listLocation,
		detailLocation: navigation.detailLocation,
		route: {
			paths: [
				"/studio/$projectId/items/$itemUid/form",
				"/studio/$projectId/items/$itemUid/form/$sectionId",
			],
			params: {
				projectId: project.projectId,
				itemUid: uid,
			},
		},
		returnToDetail: true,
		onInvalidSaveFn,
	});
	const { updateFn } = draft;
	submissionRef.current = draft.submission;
	const { enableIntervalFn, enableProductionFn } = useCapabilitySeeding({
		enableCapability,
		createFn: creation.createFn,
		updateFn,
	});
	return {
		...draft,
		rootRef,
		project,
		saved: canonical ?? fallback,
		enableIntervalFn,
		enableProductionFn,
		detailSearch: navigation.detailSearch,
		selectEntryFn,
		error: creation.error ?? draft.error,
		discardFn: () => {
			void navigation.discardFn();
		},
	};
};
