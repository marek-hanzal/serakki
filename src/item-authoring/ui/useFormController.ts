import { resolvePath } from "@tanstack/react-router";
import { useEditorShellNavigation } from "~/authoring-shell/ui/useEditorShellNavigation";
import { useEditorFormNavigation } from "~/authoring-shell/ui/useEditorFormNavigation";
import { useStudioEntry } from "~/editor-entry/ui/useStudioEntry";
import { RendererCommandRuntime } from "~/application-runtime/atom/RendererCommandRuntime";
import { readEditorProjectSourceFx } from "~/authoring-session/fx/readEditorProjectSourceFx";
import { isEditorWriteConflictFn } from "~/authoring-session/fn/isEditorWriteConflictFn";
import { match } from "ts-pattern";
import { readEditorFormIssuesFn } from "~/editor-control/fn/readEditorFormIssuesFn";
import { createId } from "@paralleldrive/cuid2";
import { createLineFn } from "~/production-authoring/fn/createLineFn";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import { useAtomSet, useAtomValue } from "@effect/atom-react";
import { revalidateLogic, useStore } from "@tanstack/react-form";
import { useCallback, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useEditorProject } from "~/authoring-session/ui/useEditorProject";
import type { FormValues } from "~/item-authoring/type/FormValues";
import { createFormSchema } from "~/item-authoring/schema/createFormSchema";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { ProjectOperationError } from "~/project-authoring/error/ProjectOperationError";
import { saveFx } from "~/item-authoring/fx/saveFx";
import { EditorForm } from "~/authoring-form/ui/EditorForm";
import { useAuthoringFormValidation } from "~/authoring-form/ui/useAuthoringFormValidation";
import { useEditorDraftSession } from "~/authoring-session/ui/useEditorDraftSession";
import type { OptionalCapability } from "~/item-authoring/type/OptionalCapability";
import type { SectionId } from "~/item-authoring/type/SectionId";
import { readSectionForPathFn } from "~/item-authoring/fn/readSectionForPathFn";
import { MergeDraftDefault } from "~/item-authoring/ui/MergeDraftDefault";
import { readSettledAsyncResultErrorFx } from "~/ui/fx/readSettledAsyncResultErrorFx";
import { useEditorUnsavedChangesRegistration } from "~/authoring-session/ui/useEditorUnsavedChangesRegistration";
import { readEditorFormValidationMessageFn as readSharedValidationMessageFn } from "~/editor-control/fn/readEditorFormValidationMessageFn";
import { useTranslator } from "~/translation/ui/useTranslator";
import { focusEditorFieldFx } from "~/editor-control/fx/focusEditorFieldFx";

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
		readonly onInvalidSectionFn: (
			section: SectionId,
			path: ReadonlyArray<PropertyKey>,
		) => void | Promise<void>;
		readonly onSavedFn?: (item: ItemSchema.Type) => void | Promise<void>;
	}

	/** Inferred to preserve TanStack Form's configured hook API without mirroring generics. */
	export type Output = ReturnType<typeof useFormController>;
}

const readFormValuesFn = (item: ItemSchema.Type): FormValues => ({
	...item,
	lines: item.lines.map((line) => ({
		...line,
		description: line.description ?? "",
	})),
	description: item.description ?? "",
	keywords: item.keywords ?? "",
	artwork: {
		scale: item.artwork.scale,
		...(item.artwork.effect === undefined
			? {}
			: {
					effect: item.artwork.effect,
				}),
		default: [
			item.artwork.default[0],
			item.artwork.default[1] ?? "",
		],
	},
	merge:
		item.merge === undefined
			? undefined
			: [
					...item.merge,
				],
});

const readFormValidationMessageFn = (
	issue: readSharedValidationMessageFn.Issue,
	textFn: (key: string) => string,
) => {
	const last = issue.path?.at(-1);
	const field = typeof last === "object" ? last.key : last;
	if (field === "itemUid" && issue.code === "too_small") return textFn("Select an item.");
	return match(issue.message)
		.with("Enable Units on this item before selecting Spend.", () => {
			return textFn("Enable Units on this item before selecting Spend.");
		})
		.with("Selected target must have Units enabled before choosing Spend.", () => {
			return textFn("Selected target must have Units enabled before choosing Spend.");
		})
		.with("Enable Units on this item before selecting Self.", () => {
			return textFn("Enable Units on this item before selecting Self.");
		})
		.with("Selected target must have Units enabled.", () => {
			return textFn("Selected target must have Units enabled.");
		})
		.otherwise(() => {
			return readSharedValidationMessageFn(issue, textFn);
		});
};

/** Owns the one local TanStack Form session shared by all item section leaves. */
export const useFormController = ({
	enableCapability,
	initialItem,
	isNew,
	onInvalidSectionFn,
	onSavedFn,
}: useFormController.Props) => {
	const studioEntry = useStudioEntry();
	const navigation = useEditorShellNavigation();

	const project = useEditorProject();
	const rootRef = useRef<HTMLElement>(null);
	const missing = !isNew && project.config.itemById.get(initialItem.uid) === undefined;
	const missingRef = useRef(missing);
	missingRef.current = missing;
	const translator = useTranslator();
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
	const { canActFn } = useEditorFormNavigation({
		projectId: project.projectId,
		identity,
	});
	const [draftBaseline, setDraftBaselineFn] = useState<{
		readonly identity: string;
		readonly values: FormValues;
	}>();
	const formValues =
		draftBaseline?.identity === identity ? draftBaseline.values : canonicalValues;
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
			createFormSchema(
				{
					config: project.config,
				},
				initialItem.uid,
			),
		[
			initialItem.uid,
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
	const form = EditorForm.useAppForm({
		formId,
		defaultValues: formValues,
		validationLogic: revalidateLogic({
			mode: "submit",
			modeAfterSubmission: "change",
		}),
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
						readEditorProjectSourceFx(project.projectId),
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
						item,
					}),
			});
			if (!attempt.saved) return;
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
				return current?.identity === identity
					? current
					: {
							identity,
							values: form.options.defaultValues ?? formValues,
						};
			});
		});
		return () => subscription.unsubscribe();
	}, [
		form,
		identity,
		formValues,
	]);
	// Published config changes invalidate project-relative errors even without a field edit.
	useLayoutEffect(() => {
		void form.validate("change");
	}, [
		form,
		schema,
	]);
	const enableLifetimeFn = useCallback(() => {
		if (form.state.values.lifetime !== undefined) return;
		form.setFieldValue("lifetime", {
			durationMs: 900_000,
			enable: true,
			rules: [],
		});
	}, [
		form,
	]);
	const enableIntervalFn = useCallback(() => {
		if (form.state.values.interval !== undefined) return;
		form.setFieldValue("interval", {
			intervalMs: 5_000,
		});
	}, [
		form,
	]);
	const enableProductionFn = useCallback(() => {
		const lines = form.state.values.lines ?? [];
		if (lines.some((line) => line.trigger === "manual")) return;
		form.setFieldValue("lines", [
			...lines,
			{
				...createLineFn(lines, "", "", createId()),
				default: !lines.some((line) => line.default),
			},
		]);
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
			.with("lifetime", () => {
				enableLifetimeFn();
			})
			.with("interval", () => {
				enableIntervalFn();
			})
			.with("units", () => {
				if (form.state.values.units === undefined) {
					form.setFieldValue("units", {
						amount: 1,
					});
				}
			})
			.with("merges", () => {
				if (form.state.values.merge === undefined || form.state.values.merge.length === 0) {
					form.setFieldValue("merge", [
						structuredClone(MergeDraftDefault),
					]);
				}
			})
			.exhaustive();
	}, [
		enableCapability,
		enableProductionFn,
		enableLifetimeFn,
		enableIntervalFn,
		form,
	]);
	const dirty = useStore(form.store, (state) => !state.isDefaultValue);
	const itemUid = useStore(form.store, (state) => state.values.uid);
	const submitting = useStore(form.store, (state) => state.isSubmitting);
	const session = useEditorDraftSession({
		identity,
		token: project.revision,
		dirty,
		pending: submitting,
		missing,
	});
	const submissionAttempts = useStore(form.store, (state) => state.submissionAttempts);
	const validationErrors = useStore(form.store, (state) => state.errorMap.onDynamic);
	const readValidationMessageFn = useCallback(
		(issue: readSharedValidationMessageFn.Issue) =>
			readFormValidationMessageFn(issue, translator.textFn),
		[
			translator.textFn,
		],
	);
	const validationIssues = useAuthoringFormValidation({
		readMessageFn: readValidationMessageFn,
		errors: validationErrors,
		submissionAttempts,
	});
	const runSaveFn = useCallback(
		async (notify: boolean) => {
			if (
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

			const issue = readEditorFormIssuesFn({
				errors: form.state.errorMap.onDynamic,
			})[0];
			if (issue === undefined) return false;

			const section = readSectionForPathFn(issue.path, values.lines);
			await onInvalidSectionFn(section, issue.path);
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
					focusEditorFieldFx({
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
	useEditorUnsavedChangesRegistration({
		discardFn,
		id: `item:${project.projectId}:${initialItem.uid}`,
		isDirtyFn: session.isDirtyFn,
		isValidFn: () => session.canSave && schema.safeParse(form.state.values).success,
		ownsRouteFn: (location) =>
			(location.routeId ===
				resolvePath(studioEntry, "./editor/items/$itemUid/form", "preserve") ||
				location.routeId ===
					resolvePath(
						studioEntry,
						"./editor/items/$itemUid/form/$sectionId",
						"preserve",
					)) &&
			"projectId" in location.params &&
			location.params.projectId === project.projectId &&
			"itemUid" in location.params &&
			location.params.itemUid === initialItem.uid,
		saveFn: saveDraftFn,
	});
	const commandError = RendererRuntime.runSync(readSettledAsyncResultErrorFx(saveItemResult));
	const persistenceError = isEditorWriteConflictFn(commandError) ? undefined : commandError;
	return useMemo(
		() => ({
			rootRef,
			confirmation: session.confirmation,
			canonicalItem: initialItem,
			discardFn,
			enableLifetimeFn,
			enableIntervalFn,
			enableProductionFn,
			error: session.error ?? persistenceError,
			isDirty: dirty,
			isSaving: submitting,
			missing,
			form,
			initialItem,
			itemUid,
			project,
			saveFn,
			validationIssues,
		}),
		[
			discardFn,
			session.confirmation,
			enableLifetimeFn,
			enableIntervalFn,
			enableProductionFn,
			dirty,
			persistenceError,
			session.error,
			form,
			initialItem,
			itemUid,
			project,
			saveFn,
			submitting,
			missing,
			validationIssues,
		],
	);
};
