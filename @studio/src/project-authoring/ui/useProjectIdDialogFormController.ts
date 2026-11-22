import { Effect, Equal } from "effect";
import * as AtomRef from "effect/reactivity/AtomRef";
import {
	useCallback,
	useLayoutEffect,
	useMemo,
	useRef,
	useSyncExternalStore,
	type FormEvent,
	type RefObject,
} from "react";
import { match } from "ts-pattern";

import { useStudioSaveShortcut } from "~studio/studio-control/ui/useStudioSaveShortcut";
import { OpaqueIdSchema } from "~/game-value/schema/OpaqueIdSchema";
import { readProjectIdCollisionErrorFn } from "~studio/project-authoring/fn/readProjectIdCollisionErrorFn";
import { readTopOverlayFx } from "~/primitive/fx/readTopOverlayFx";

export namespace useProjectIdDialogFormController {
	export interface Props {
		readonly error?: unknown;
		/** Rename starts from the current Project ID and rejects submitting it unchanged. */
		readonly initialProjectId: string;
		readonly mode: "create" | "rename";
		readonly onCancelFn: () => void;
		readonly onSubmitFn: (projectId: string) => void;
		readonly pending: boolean;
	}

	export interface Output {
		readonly formRef: RefObject<HTMLFormElement | null>;
		readonly projectId: string;
		readonly fieldError: string | undefined;
		readonly projectIdCollisionError: string | undefined;
		readonly changeProjectIdFn: (value: string) => void;
		readonly cancelFn: () => void;
		readonly submitFn: (event: FormEvent<HTMLFormElement>) => void;
	}
}

/** Owns one dialog's editable draft and focus; accepted Create/Rename settlement stays with its caller. */
export const useProjectIdDialogFormController = ({
	error,
	initialProjectId,
	mode,
	onCancelFn,
	onSubmitFn,
	pending,
}: useProjectIdDialogFormController.Props): useProjectIdDialogFormController.Output => {
	const formRef = useRef<HTMLFormElement>(null);
	const unchangedProjectId = mode === "rename" ? initialProjectId : undefined;
	const draftOwner = useMemo(
		() =>
			AtomRef.make({
				projectId: initialProjectId,
				submitted: false,
			}),
		[
			initialProjectId,
			mode,
		],
	);
	const readDraftFn = useCallback(
		() => draftOwner.value,
		[
			draftOwner,
		],
	);
	const subscribeDraftFn = useCallback(
		(notifyFn: () => void) => draftOwner.subscribe(notifyFn),
		[
			draftOwner,
		],
	);
	const draft = useSyncExternalStore(subscribeDraftFn, readDraftFn, readDraftFn);
	const admission = useMemo(
		() => ({
			active: false,
		}),
		[
			draftOwner,
			draft,
			pending,
			onCancelFn,
			onSubmitFn,
		],
	);
	useLayoutEffect(() => {
		admission.active = true;
		return () => {
			admission.active = false;
		};
	}, [
		admission,
	]);
	const parsed = OpaqueIdSchema.safeParse(draft.projectId);
	const projectIdCollisionError = readProjectIdCollisionErrorFn(error);
	const fieldError = match({
		submitted: draft.submitted,
		valid: parsed.success,
		unchanged: draft.projectId === unchangedProjectId,
	})
		.with(
			{
				submitted: false,
			},
			() => undefined,
		)
		.with(
			{
				valid: false,
			},
			() => "Project ID is required.",
		)
		.with(
			{
				unchanged: true,
			},
			() => "Choose a different Project ID.",
		)
		.otherwise(() => projectIdCollisionError);
	useLayoutEffect(() => {
		const form = formRef.current;
		if (fieldError === undefined || pending || form === null) return;
		let active = true;
		const frame = requestAnimationFrame(() => {
			if (
				!active ||
				draftOwner.value !== draft ||
				formRef.current !== form ||
				!form.isConnected
			)
				return;
			// A live draft can be covered while its validation frame waits.
			if (
				form.closest("[data-ui-overlay-layer]") !==
				Effect.runSync(readTopOverlayFx(form.ownerDocument))
			)
				return;
			form.querySelector<HTMLElement>("[data-ui-invalid='true']")?.focus();
		});
		return () => {
			active = false;
			cancelAnimationFrame(frame);
		};
	}, [
		draftOwner,
		draft,
		fieldError,
		pending,
	]);
	useStudioSaveShortcut({
		target: formRef,
		saveEnabled: !pending,
		saveFn: () => {
			if (admission.active && !pending && draftOwner.value === draft)
				formRef.current?.requestSubmit();
		},
	});
	return {
		formRef,
		projectId: draft.projectId,
		fieldError,
		projectIdCollisionError,
		changeProjectIdFn: (value) => {
			if (admission.active && draftOwner.value === draft)
				draftOwner.set({
					projectId: value,
					submitted: false,
				});
		},
		cancelFn: () => {
			if (admission.active && !pending && draftOwner.value === draft) onCancelFn();
		},
		submitFn: (event) => {
			event.preventDefault();
			if (!admission.active || pending || draftOwner.value !== draft) return;
			// Consume this rendered submission even when a retry has identical text and validation state.
			draftOwner.set(
				Equal.byReference({
					projectId: draft.projectId,
					submitted: true,
				}),
			);
			if (parsed.success && draft.projectId !== unchangedProjectId) onSubmitFn(parsed.data);
		},
	};
};
