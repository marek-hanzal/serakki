import type { z } from "zod";
import type { ResourceProjectionSchema } from "~/game-config-resource/schema/ResourceProjectionSchema";
import { createClientOnlyFn } from "@tanstack/react-start";
import { CircleCheck } from "lucide-react";

import { StudioAudioResourceManager } from "~studio/audio-authoring/ui/StudioAudioResourceManager";
import { StudioSectionShortcutNavigation } from "~studio/authoring-shell/ui/StudioSectionShortcutNavigation";

import { SfxEventPresentation } from "~studio/sfx-authoring/constant/SfxEventPresentation";
import { useStudioSfxManagerController } from "~studio/sfx-authoring/ui/useStudioSfxManagerController";
import { StudioSfxSlots } from "~studio/sfx-authoring/ui/StudioSfxSlots";

/** Renders the project SFX library over the shared audio authoring surface. */
export const StudioSfxManager = createClientOnlyFn(() => {
	const controller = useStudioSfxManagerController();
	const viewOptions = [
		{
			label: "All",
			value: "all",
			shortcut: "a",
		},
		{
			label: "Assigned",
			value: "assigned",
			shortcut: "s",
		},
		{
			label: "Unused",
			value: "unused",
			shortcut: "u",
		},
	] as const satisfies ReadonlyArray<
		Omit<StudioSectionShortcutNavigation.Option<useStudioSfxManagerController.View>, "icon">
	>;
	const renderResourceActionFn = (resource: z.infer<typeof ResourceProjectionSchema>) => {
		const assignedEvents = SfxEventPresentation.filter(
			({ event }) => controller.resourceUidByEvent[event] === resource.uid,
		);
		return assignedEvents.length === 0 ? null : (
			<span
				className="inline-flex shrink-0 items-center gap-1 text-xs font-medium text-accent"
				data-ui="StudioSfxAssignmentBadge"
				title={assignedEvents.map(({ label }) => label).join(", ")}
			>
				<CircleCheck className="size-4" />
				{assignedEvents.length}
			</span>
		);
	};

	return (
		<StudioAudioResourceManager
			controller={controller}
			revealedResource={controller.revealedResource}
			onResourceDragStartFn={
				controller.mutationDisabled
					? undefined
					: (event, resourceUid) => {
							event.dataTransfer.effectAllowed = "copy";
							event.dataTransfer.setData("text/plain", String(resourceUid));
							controller.setDraggedResourceUidFn(resourceUid);
						}
			}
			onResourceDragEndFn={() => controller.setDraggedResourceUidFn(undefined)}
			sidePanel={<StudioSfxSlots controller={controller} />}
			extraError={controller.assignmentError}
			renderResourceActionFn={renderResourceActionFn}
			resources={controller.sfx}
			secondaryNavigation={
				<StudioSectionShortcutNavigation
					dataUi="StudioSfxView"
					onChangeFn={controller.setViewFn}
					options={viewOptions}
					value={controller.view}
				/>
			}
		/>
	);
});
