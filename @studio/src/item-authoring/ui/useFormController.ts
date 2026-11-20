// long-file: 543 lines; one item Form session: draft baseline, save admission, invalid-section focus, capability seeding and unsaved-changes registration guard the same current Form and draft session.
import { useStudioUidCreation } from "~studio/authoring-session/ui/useStudioUidCreation";
import { resolvePath } from "@tanstack/react-router";
import { useStudioShellNavigation } from "~studio/authoring-shell/ui/useStudioShellNavigation";
import { useStudioFormNavigation } from "~studio/authoring-shell/ui/useStudioFormNavigation";
import { useStudioEntry } from "~studio/studio-entry/ui/useStudioEntry";
import { RendererCommandRuntime } from "~/application-runtime/atom/RendererCommandRuntime";
import { readStudioProjectSourceFx } from "~studio/authoring-session/fx/readStudioProjectSourceFx";
import { isStudioWriteConflictFn } from "~studio/authoring-session/fn/isStudioWriteConflictFn";
import { isMatching, match, P } from "ts-pattern";
import { readStudioFormIssuesFn } from "~studio/studio-control/fn/readStudioFormIssuesFn";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import { useAtomSet, useAtomValue } from "@effect/atom-react";
import { useStore } from "@tanstack/react-form";
import { useCallback, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useStudioProject } from "~studio/authoring-session/ui/useStudioProject";
import type { FormValues } from "~studio/item-authoring/type/FormValues";
import { createFormSchema } from "~studio/item-authoring/schema/createFormSchema";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { ProjectOperationError } from "~studio/project-authoring/error/ProjectOperationError";
import { saveFx } from "~studio/item-authoring/fx/saveFx";
import { StudioForm } from "~studio/authoring-form/ui/StudioForm";
import { useAuthoringFormValidation } from "~studio/authoring-form/ui/useAuthoringFormValidation";
import { validateAuthoringFormFn } from "~studio/authoring-form/ui/validateAuthoringFormFn";
import { useStudioDraftSession } from "~studio/authoring-session/ui/useStudioDraftSession";
import type { OptionalCapability } from "~studio/item-authoring/type/OptionalCapability";
import type { SectionId } from "~studio/item-authoring/type/SectionId";
import { readSectionForPathFn } from "~studio/item-authoring/fn/readSectionForPathFn";
import { InteractionDraftDefault } from "~studio/item-authoring/ui/InteractionDraftDefault";
import { readSettledAsyncResultErrorFx } from "~/primitive/fx/readSettledAsyncResultErrorFx";
import { useStudioUnsavedChangesRegistration } from "~studio/authoring-session/ui/useStudioUnsavedChangesRegistration";
import { readStudioFormValidationMessageFn as readSharedValidationMessageFn } from "~studio/studio-control/fn/readStudioFormValidationMessageFn";

import { focusStudioFieldFx } from "~studio/studio-control/fx/focusStudioFieldFx";

import * as Atom from "effect/reactivity/Atom";

const createSaveCommandAtomFn = (projectId: string) =>
	RendererCommandRuntime.fn((props: Omit<saveFx.Props, "projectId">) =>
		saveFx({
			...props,
			projectId,
		}),
	).pipe(Atom.setIdleTTL(0));

export namespace useFormController {
	export interface Props {
		readonly enableCapability?: OptionalCapability;
		readonly initialItem: ItemSchema.Type;
		readonly isNew: boolean;
		readonly create?: boolean;
		readonly onInvalidSectionFn: (
			section: SectionId,
			path: ReadonlyArray<PropertyKey>,
			conditionUid?: number,
		) => void | Promise<void>;
		readonly onSavedFn?: (item: ItemSchema.Type) => void | Promise<void>;
	}

	/** Inferred to preserve TanStack Form's configured hook API without mirroring generics. */
	export type Output = ReturnType<typeof useFormController>;
}

const readFormValuesFn = (item: ItemSchema.Type): FormValues => ({
	...item,
	counters: item.counters ?? [],
	description: item.description ?? "",
	keywords: item.keywords ?? "",
	interactions:
		item.interactions === undefined
			? undefined
			: [
					...item.interactions,
				],
});

const readFormValidationMessageFn = (issue: readSharedValidationMessageFn.Issue) => {
	const last = issue.path?.at(-1);
	const field = match(last)
		.with(
			{
				key: P.select(),
			},
			(key) => key,
		)
		.otherwise((field) => field);
	return match({
		field,
		issue,
	})
		.with(
			{
				field: "cells",
				issue: {
					code: "too_small",
				},
			},
			() => "Set at least one neighbor.",
		)
		.with(
			{
				field: "itemUid",
				issue: {
					code: "too_small",
				},
			},
			() => "Select an item.",
		)
		.otherwise(() => readSharedValidationMessageFn(issue));
};

/** Owns the one local TanStack Form session shared by all item section leaves. */
export const useFormController = ({
	enableCapability,
	initialItem,
	isNew,
	create,
	onInvalidSectionFn,
	onSavedFn,
}: useFormController.Props) => {
	const creation = useStudioUidCreation();
	const studioEntry = useStudioEntry();
	const navigation = useStudioShellNavigation();

	const project = useStudioProject();
	// A foreign publication cannot acknowledge this form's original create intent.
	const creatingRef = useRef(create === true || isNew);
	const rootRef = useRef<HTMLElement>(null);
	const missing = !isNew && project.config.itemById.get(initialItem.uid) === undefined;
	const missingRef = useRef(missing);
	missingRef.current = missing;

	const canonicalValues = useMemo<FormValues>(
		() => readFormValuesFn(initialItem),
		[
			initialItem,
		],
	);
	const identity = JSON.stringify([
		project.projectId,
		"item",
		initialItem.uid,
	]);
	const { canActFn } = useStudioFormNavigation({
		projectId: project.projectId,
		identity,
	});
	const [draftBaseline, setDraftBaselineFn] = useState<{
		readonly identity: string;
		readonly values: FormValues;
	}>();
	const formValues = match(draftBaseline)
		.with(
			{
				identity,
			},
			({ values }) => values,
		)
		.otherwise(() => canonicalValues);
	const formId = useMemo(
		() =>
			JSON.stringify([
				identity,
				formValues,
			]),
		[
			identity,
			formValues,
		],
	);
	useLayoutEffect(() => {
		setDraftBaselineFn(undefined);
	}, [
		identity,
	]);
	const schema = useMemo(
		() =>
			createFormSchema({
				config: project.config,
			}),
		[
			project.config,
		],
	);
	// A replacement form owns fresh command state; durable writes keep their own lifetime.
	const saveItemAtom = useMemo(
		() => createSaveCommandAtomFn(project.projectId),
		[
			project.projectId,
		],
	);
	const saveItemResult = useAtomValue(saveItemAtom);
	const saveItemFn = useAtomSet(saveItemAtom, {
		mode: "promise",
	});
	const form = StudioForm.useAppForm({
		formId,
		defaultValues: formValues,
		validationLogic: validateAuthoringFormFn,
		validators: {
			onDynamic: schema,
		},
		// The initiating capture must survive TanStack's awaited validation before write admission.
		onSubmitMeta: {
			isCurrentFn: (): boolean => false,
			canAdmitFn: (): boolean => false,
			notify: false,
			succeeded: false,
		},
		onSubmit: async ({ formApi, value, meta: submission }) => {
			if (missingRef.current || !submission.canAdmitFn()) return;
			const item = schema.parse(value);
			const attempt = await session.saveWithConfirmationFn({
				canAdmitFn: submission.canAdmitFn,
				source: {
					token: project.revision,
					value: project,
				},
				readSourceFn: async () => {
					const fresh = await RendererRuntime.runPromise(
						readStudioProjectSourceFx(project.projectId),
					);
					if (!isNew && !fresh.config.itemById.has(item.uid))
						throw new ProjectOperationError({
							reason: "invalid-item",
							message:
								"This item was deleted while you were editing. Your draft has not been saved.",
						});
					return {
						token: fresh.revision,
						value: fresh,
					};
				},
				writeFn: ({ token, value: fresh }) =>
					saveItemFn({
						config: fresh.config,
						expectedRevision: token,
						createOnly: creatingRef.current,
						onCommittedFn: () => {
							creatingRef.current = false;
						},
						item,
					}),
			});
			if (
				!isMatching(
					{
						saved: true,
					},
					attempt,
				)
			)
				return;
			const saved = attempt.value;
			// Persistence survives the draft; completion UI belongs only to its original session.
			if (!submission.isCurrentFn()) return;
			submission.succeeded = true;
			session.settleFn(session.expectedTokenRef.current);
			formApi.reset(readFormValuesFn(saved));
			if (submission.notify && submission.canAdmitFn()) await onSavedFn?.(saved);
		},
	});
	const currentFormRef = useRef<typeof form | undefined>(undefined);
	useLayoutEffect(() => {
		currentFormRef.current = form;
		return () => {
			if (currentFormRef.current === form) currentFormRef.current = undefined;
		};
	}, [
		form,
	]);
	useLayoutEffect(() => {
		// Native Form owns values. Pin only its original defaults while editing or submitting.
		const subscription = form.store.subscribe((state) => {
			if (currentFormRef.current !== form) return;
			setDraftBaselineFn((current) => {
				if (state.isDefaultValue && !state.isSubmitting) return undefined;
				return match(current)
					.with(
						{
							identity,
						},
						(current) => current,
					)
					.otherwise(() => ({
						identity,
						values: form.options.defaultValues ?? formValues,
					}));
			});
		});
		return () => subscription.unsubscribe();
	}, [
		form,
		identity,
		formValues,
	]);
	// Errors from the last Save also expire when the project-relative schema changes.
	useLayoutEffect(() => {
		void form.validate("change");
	}, [
		form,
		schema,
	]);
	const enableIntervalFn = useCallback(
		() =>
			creation.createFn((uid) => {
				if (currentFormRef.current !== form || form.state.values.interval !== undefined)
					return;
				form.setFieldValue("interval", [
					{
						uid,
						intervalMs: 5000,
						type: "sequence",
						outcome: [],
					},
				]);
			}),
		[
			form,
			creation.createFn,
		],
	);
	const enableProductionFn = useCallback(() => {
		if (form.state.values.production !== undefined) return;
		form.setFieldValue("production", {
			lines: [],
		});
	}, [
		form,
	]);
	const initializedCapability = useRef(false);
	useLayoutEffect(() => {
		if (initializedCapability.current || enableCapability === undefined) return;
		initializedCapability.current = true;
		match(enableCapability)
			.with("production", () => {
				enableProductionFn();
			})
			.with("interval", () => {
				enableIntervalFn();
			})
			.with("apply", "receive", (direction) => {
				void creation.createFn((uid) => {
					if (currentFormRef.current !== form) return;
					const interactions = form.state.values.interactions ?? [];
					if (interactions.some(({ on }) => on === direction)) return;
					form.setFieldValue("interactions", [
						...interactions,
						{
							...structuredClone(InteractionDraftDefault),
							on: direction,
							uid,
						},
					]);
				});
			})
			.exhaustive();
	}, [
		enableCapability,
		enableProductionFn,
		enableIntervalFn,
		form,
	]);
	const dirty = useStore(form.store, (state) => !state.isDefaultValue);
	const submitting = useStore(form.store, (state) => state.isSubmitting);
	const session = useStudioDraftSession({
		identity,
		token: project.revision,
		dirty,
		pending: submitting,
		missing,
	});
	const submissionAttempts = useStore(form.store, (state) => state.submissionAttempts);
	const validationErrors = useStore(form.store, (state) => state.errorMap.onDynamic);
	const validationIssues = useAuthoringFormValidation({
		readMessageFn: readFormValidationMessageFn,
		errors: validationErrors,
		submissionAttempts,
	});
	const runSaveFn = useCallback(
		async (notify: boolean) => {
			if (
				// biome-ignore lint/plugin/review-long-condition: Submission must belong to the current draft and a live Item. User-triggered submission also needs action admission.
				(notify && !canActFn()) ||
				currentFormRef.current !== form ||
				missingRef.current ||
				form.state.isSubmitting ||
				(form.state.isDefaultValue && !isNew)
			)
				return false;
			const isCurrentFn = session.captureFn();
			const submission = {
				isCurrentFn: () => isCurrentFn() && currentFormRef.current === form,
				canAdmitFn: () =>
					isCurrentFn() && currentFormRef.current === form && (!notify || canActFn()),
				notify,
				succeeded: false,
			};
			const validation = form.handleSubmit(submission);
			const values = form.state.values;
			const attempt = form.state.submissionAttempts;
			await validation;
			// An accepted save can replace the pristine Form; retired validation cannot admit its write.
			if (!isCurrentFn()) return false;
			if (submission.succeeded) return true;
			if (currentFormRef.current !== form) return false;
			const isValidationCurrentFn = () =>
				isCurrentFn() &&
				currentFormRef.current === form &&
				form.state.values === values &&
				form.state.submissionAttempts === attempt &&
				!form.state.isSubmitting;
			if (!isValidationCurrentFn()) return false;

			const issue = readStudioFormIssuesFn({
				errors: form.state.errorMap.onDynamic,
			})[0];
			// biome-ignore lint/plugin/review-if-heavy-block: Only a current submission that reached validation can expose its first mapped issue. The earlier guards handle ownership and settlement.
			if (issue === undefined) return false;

			const section = readSectionForPathFn(issue.path, values);
			const invalidConditionUid = isMatching({
				0: "conditions",
				1: P.number,
			})(issue.path)
				? values.conditions[issue.path[1]]?.uid
				: undefined;
			if (invalidConditionUid === undefined) await onInvalidSectionFn(section, issue.path);
			else await onInvalidSectionFn(section, issue.path, invalidConditionUid);
			if (!isValidationCurrentFn()) return false;
			const root = rootRef.current;
			if (root === null || root.dataset.uiItemSection !== section) return false;
			const target = root.querySelector<HTMLElement>(
				"input[data-ui-invalid='true'], textarea[data-ui-invalid='true'], button[data-ui-invalid='true'], [data-ui-invalid='true'] input, [data-ui-invalid='true'] textarea, [data-ui-invalid='true'] button",
			);
			if (target === null) return false;
			const focusInvalidFieldFn = () => {
				if (!isValidationCurrentFn() || !navigation.canNavigateFn()) return;
				// Keep this frame on its exact rendered destination, even if the same Form later returns to it.
				if (
					rootRef.current !== root ||
					root.dataset.uiItemSection !== section ||
					target.closest("[data-ui-invalid='true']") === null
				)
					return;
				RendererRuntime.runSync(
					focusStudioFieldFx({
						root,
						field: target,
					}),
				);
			};
			if (typeof requestAnimationFrame === "function") {
				requestAnimationFrame(focusInvalidFieldFn);
			} else {
				setTimeout(focusInvalidFieldFn, 0);
			}
			return false;
		},
		[
			form,
			isNew,
			canActFn,
			navigation,
			onInvalidSectionFn,
			session.captureFn,
		],
	);
	const saveFn = useCallback(
		() => runSaveFn(true),
		[
			runSaveFn,
		],
	);
	const saveDraftFn = useCallback(
		() => runSaveFn(false),
		[
			runSaveFn,
		],
	);
	const discardFn = useCallback(() => {
		if (currentFormRef.current !== form) return;
		session.resetFn();
		form.reset(canonicalValues);
		setDraftBaselineFn(undefined);
	}, [
		form,
		canonicalValues,
		session.resetFn,
	]);
	useStudioUnsavedChangesRegistration({
		discardFn,
		id: `item:${project.projectId}:${initialItem.uid}`,
		isDirtyFn: session.isDirtyFn,
		isValidFn: () => session.canSave && schema.safeParse(form.state.values).success,
		ownsRouteFn: (location) =>
			(location.fullPath === resolvePath(studioEntry, "./items/$itemUid/form", "preserve") ||
				location.fullPath ===
					resolvePath(studioEntry, "./items/$itemUid/form/$sectionId", "preserve")) &&
			isMatching(
				{
					projectId: project.projectId,
					itemUid: initialItem.uid,
				},
				location.params,
			),
		saveFn: saveDraftFn,
	});
	const commandError = RendererRuntime.runSync(readSettledAsyncResultErrorFx(saveItemResult));
	const persistenceError = isStudioWriteConflictFn(commandError) ? undefined : commandError;
	return useMemo(
		() => ({
			rootRef,
			confirmation: session.confirmation,
			discardFn,
			enableIntervalFn,
			enableProductionFn,
			error: creation.error ?? session.error ?? persistenceError,
			isDirty: dirty,
			isSaving: submitting,
			missing,
			form,
			project,
			saveFn,
			validationIssues,
		}),
		[
			discardFn,
			session.confirmation,
			enableIntervalFn,
			enableProductionFn,
			dirty,
			persistenceError,
			session.error,
			form,
			project,
			saveFn,
			submitting,
			missing,
			validationIssues,
		],
	);
};
