import * as AtomRef from "effect/reactivity/AtomRef";
import {
	useCallback,
	useEffect,
	useLayoutEffect,
	useMemo,
	useRef,
	useSyncExternalStore,
	type RefObject,
} from "react";

import { useEditorProjectSearch } from "~/authoring-session/ui/useEditorProject";
import { ProjectAvatarKeys } from "~/project-authoring/schema/ProjectFormSchema";
import type { ProjectResourceSchema } from "~/project-authoring/schema/ProjectResourceSchema";
import { useProjectFormSession } from "~/project-authoring/ui/ProjectFormContext";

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
	const search = useEditorProjectSearch();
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
	useEffect(() => {
		if (initialAvatarIndex === undefined) return;
		const slot = ProjectAvatarKeys[initialAvatarIndex];
		if (slot === undefined) return;
		avatarGridRef.current
			?.querySelector<HTMLButtonElement>(
				`[data-ui="EditorProjectAvatarSelect"][data-avatar-slot="${slot}"]`,
			)
			?.focus();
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
