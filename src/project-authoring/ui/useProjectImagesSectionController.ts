import { Effect } from "effect";
import * as AtomRef from "effect/reactivity/AtomRef";
import {
	useCallback,
	useLayoutEffect,
	useMemo,
	useRef,
	useSyncExternalStore,
	type RefObject,
} from "react";

import { useStudioProjectSearch } from "~/authoring-session/ui/useStudioProjectSearch";
import { ProjectAvatarKeys } from "~/project-authoring/constant/ProjectAvatarKeys";
import type { ProjectResourceSchema } from "~/project-authoring/schema/ProjectResourceSchema";
import { useProjectFormSession } from "~/project-authoring/ui/useProjectFormSession";
import { readTopOverlayFx } from "~/ui/fx/readTopOverlayFx";

type ProjectAvatarSlot = (typeof ProjectAvatarKeys)[number];

export namespace useProjectImagesSectionController {
	export interface Props {
		readonly initialAvatarIndex?: number;
	}

	export interface Output {
		readonly avatarGridRef: RefObject<HTMLDivElement | null>;
		readonly imageResources: readonly ProjectResourceSchema.Type[];
		readonly pickerOpen: boolean;
		readonly openPickerFn: (slot: ProjectAvatarSlot) => void;
		readonly clearAvatarFn: (slot: ProjectAvatarSlot) => void;
		readonly closePickerFn: () => void;
		readonly selectImageFn: (resourceUid: string) => void;
		readonly canRestoreFocusFn: () => boolean;
		readonly searchFn: (query: string) => readonly string[];
	}
}

/** Owns one snapshot-bound avatar request and its focus permission; native Form retains the draft. */
export const useProjectImagesSectionController = ({
	initialAvatarIndex,
}: useProjectImagesSectionController.Props): useProjectImagesSectionController.Output => {
	const { form, project, canEditFn } = useProjectFormSession();
	const search = useStudioProjectSearch();
	const searchFn = useCallback(
		(query: string) => search.searchResourcesFn("image", query).map(({ uid }) => uid),
		[
			search,
		],
	);
	const owner = useMemo(
		() => ({
			active: false,
			picker: AtomRef.make<
				| {
						readonly slot: ProjectAvatarSlot;
				  }
				| undefined
			>(undefined),
		}),
		[
			form,
			project,
			canEditFn,
		],
	);
	const readPickerFn = useCallback(
		() => owner.picker.value,
		[
			owner,
		],
	);
	const subscribePickerFn = useCallback(
		(notifyFn: () => void) => owner.picker.subscribe(notifyFn),
		[
			owner,
		],
	);
	const picker = useSyncExternalStore(subscribePickerFn, readPickerFn, readPickerFn);
	useLayoutEffect(() => {
		owner.active = true;
		return () => {
			owner.active = false;
			owner.picker.set(undefined);
		};
	}, [
		owner,
	]);
	const avatarGridRef = useRef<HTMLDivElement>(null);
	const imageResources = useMemo(
		() => project.resources.filter((resource) => resource.type === "image"),
		[
			project.resources,
		],
	);
	// Destination controls can commit before routed write admission opens; focus uses native DOM locking.
	useLayoutEffect(() => {
		if (initialAvatarIndex === undefined) return;
		if (!owner.active || form.state.isSubmitting || owner.picker.value !== undefined) return;
		const slot = ProjectAvatarKeys[initialAvatarIndex];
		if (slot === undefined) return;
		const grid = avatarGridRef.current;
		if (grid === null || !grid.isConnected) return;
		if (Effect.runSync(readTopOverlayFx(grid.ownerDocument)) !== undefined) return;
		const target = grid.querySelector<HTMLButtonElement>(
			`[data-ui="StudioProjectAvatarSelect"][data-avatar-slot="${slot}"]`,
		);
		// biome-ignore lint/plugin/review-if-heavy-block: Avatar focus may run only after the current slot has a visible, enabled element outside hidden or inert containers.
		if (
			target === null ||
			target.matches(":disabled") ||
			target.closest("[hidden], [inert]") !== null
		)
			return;
		target.focus();
		// An index is a one-shot request; publication, unlocking or closing a cover must not replay it.
	}, [
		initialAvatarIndex,
	]);
	const closePickerFn = useCallback(() => {
		if (owner.active && canEditFn() && owner.picker.value === picker)
			owner.picker.set(undefined);
	}, [
		owner,
		canEditFn,
		picker,
	]);
	const selectImageFn = useCallback(
		(resourceUid: string) => {
			if (
				!owner.active ||
				!canEditFn() ||
				picker === undefined ||
				owner.picker.value !== picker
			)
				return;
			if (!imageResources.some((resource) => resource.uid === resourceUid)) return;
			// Consume before native Form subscribers can reenter the accepted choice.
			owner.picker.set(undefined);
			form.setFieldValue(`avatars.${picker.slot}`, resourceUid);
		},
		[
			owner,
			canEditFn,
			picker,
			imageResources,
			form,
		],
	);
	const canRestoreFocusFn = useCallback(
		() => owner.active && canEditFn() && owner.picker.value === undefined,
		[
			owner,
			canEditFn,
		],
	);
	return {
		avatarGridRef,
		imageResources,
		pickerOpen: picker !== undefined,
		openPickerFn: (slot) => {
			if (owner.active && canEditFn())
				owner.picker.set({
					slot,
				});
		},
		clearAvatarFn: (slot) => {
			if (owner.active && canEditFn()) form.setFieldValue(`avatars.${slot}`, "");
		},
		closePickerFn,
		selectImageFn,
		canRestoreFocusFn,
		searchFn,
	};
};
