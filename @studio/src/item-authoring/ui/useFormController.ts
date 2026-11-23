// long-file: 273 lines; one Item draft session: the catalogue draft, its save decision with invalid-section focus and the discard destination bind the same Item draft.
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
import type { ItemFormSeed } from "~studio/item-authoring/type/ItemFormSeed";
import type { OptionalCapability } from "~studio/item-authoring/type/OptionalCapability";
import type { SectionId } from "~studio/item-authoring/type/SectionId";
import { useCapabilitySeeding } from "~studio/item-authoring/ui/useCapabilitySeeding";
import { useItemFormNavigation } from "~studio/item-authoring/ui/useItemFormNavigation";
import type { LineAuthoringContext } from "~studio/production-authoring/ui/LineAuthoringContext";
import { ProjectOperationError } from "~studio/project-authoring/error/ProjectOperationError";
import type { ProjectPayloadSchema } from "~studio/project-authoring/schema/ProjectPayloadSchema";
import { readStudioFormIssuesFn } from "~studio/studio-control/fn/readStudioFormIssuesFn";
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
		readonly submission: LineAuthoringContext.Submission;
		readonly editFn: (change: Partial<Omit<FormValues, "uid">>) => void;
		readonly updateFn: (update: (current: FormValues) => FormValues) => void;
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
	const navigation = useItemFormNavigation({
		projectId: project.projectId,
		item: initialItem,
		isNew,
		sectionId,
		seed,
		selection,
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
	});
	const { value, updateFn, saveFn: saveDraftFn } = draft;
	// Each Save attempt owns its found issues for focus until the draft value changes.
	const [attempt, setAttemptFn] = useState<{
		readonly count: number;
		readonly value: FormValues;
		readonly issues: ReadonlyArray<StudioFormValidationIssue>;
	}>({
		count: 0,
		value,
		issues: [],
	});
	const latestRef = useRef({
		value,
		attempt,
	});
	latestRef.current = {
		value,
		attempt,
	};
	const submission = useMemo(
		() => ({
			attempt: attempt.count,
			issues: attempt.value === value ? attempt.issues : [],
		}),
		[
			attempt,
			value,
		],
	);
	const { enableIntervalFn, enableProductionFn } = useCapabilitySeeding({
		enableCapability,
		createFn: creation.createFn,
		updateFn,
	});
	const { openInvalidSectionFn } = navigation;
	const saveFn = useCallback(async () => {
		const parsed = schema.safeParse(value);
		const current = {
			count: latestRef.current.attempt.count + 1,
			value,
			issues: readStudioFormIssuesFn({
				errors: parsed.success
					? undefined
					: {
							save: parsed.error.issues,
						},
			}),
		};
		setAttemptFn(current);
		const saved = await saveDraftFn();
		if (saved || parsed.success) return saved;
		const issue = current.issues[0];
		if (issue === undefined) return false;
		const isAttemptCurrentFn = () =>
			latestRef.current.attempt === current && latestRef.current.value === current.value;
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
					isAttemptCurrentFn() &&
					shell.canNavigateFn() &&
					root.dataset.uiItemSection === section,
			}),
		);
		return false;
	}, [
		value,
		schema,
		saveDraftFn,
		openInvalidSectionFn,
		shell.canNavigateFn,
	]);
	const interactions = value.interactions;
	return {
		...draft,
		rootRef,
		project,
		saved: canonical ?? fallback,
		submission,
		enableIntervalFn,
		enableProductionFn,
		error: creation.error ?? draft.error,
		saveFn,
		discardFn: () => {
			const selected =
				interactions?.find(
					(interaction, index) =>
						index === selection.interactionIndex && interaction.on === sectionId,
				) ?? interactions?.find(({ on }) => on === sectionId);
			void navigation.discardFn(selected?.uid);
		},
	};
};
