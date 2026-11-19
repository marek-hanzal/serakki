import type { z } from "zod";
import type { ResourceProjectionSchema } from "~/game-config-resource/schema/ResourceProjectionSchema";
import { match } from "ts-pattern";
import { createClientOnlyFn } from "@tanstack/react-start";
import { ChevronRight, CircleCheck, LoaderCircle, Pause, Play, SearchX } from "lucide-react";

import { StudioAudioResourceManager } from "~studio/audio-authoring/ui/StudioAudioResourceManager";
import { StudioSectionShortcutNavigation } from "~studio/authoring-shell/ui/StudioSectionShortcutNavigation";
import { StudioFormSectionDivider } from "~studio/studio-control/ui/StudioFormSectionDivider";
import { StudioClearButton } from "~studio/studio-control/ui/StudioClearButton";

import { SfxEventPresentation } from "~studio/sfx-authoring/constant/SfxEventPresentation";
import { useStudioSfxManagerController } from "~studio/sfx-authoring/ui/useStudioSfxManagerController";
import { readDataUiFn } from "~studio/ui/fn/readDataUiFn";
import { LinkButton } from "~studio/ui/ui/LinkButton";
import { Status } from "~studio/ui/ui/Status";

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

/** Slots remain visible independently of library search and usage filters. */
const StudioSfxSlots = ({
	controller,
}: {
	readonly controller: useStudioSfxManagerController.Output;
}) => {
	const blocked = controller.mutationDisabled;
	const canDrop = !blocked && controller.draggedResourceUid !== undefined;
	const visibleSlots = SfxEventPresentation.filter((option) => {
		const assigned = controller.resourceUidByEvent[option.event] !== undefined;
		return match(controller.view)
			.with("all", () => true)
			.with("assigned", () => assigned)
			.with("unused", () => !assigned)
			.exhaustive();
	});
	if (visibleSlots.length === 0)
		return (
			<Status
				dataUi="StudioSfxSlotsEmpty"
				icon={SearchX}
				size="large"
				variant="flat"
				title={controller.view === "assigned" ? "No assigned slots" : "No unassigned slots"}
				description={
					controller.view === "assigned"
						? "No slots have a sound assigned. Switch to All and drag a sound onto a slot."
						: "Every slot has a sound assigned. Switch to All to see them."
				}
			/>
		);
	return (
		<div
			className="grid gap-6"
			data-ui="StudioSfxSlots"
		>
			{(
				[
					"Item",
					"Job",
					"Other",
				] as const
			)
				.filter((group) => visibleSlots.some((option) => option.group === group))
				.map((group) => (
					<section
						className="grid gap-3"
						key={group}
					>
						<StudioFormSectionDivider title={group} />
						<div className="ak-list grid gap-2">
							{visibleSlots
								.filter((option) => option.group === group)
								.map((option) => {
									const resourceUid = controller.resourceUidByEvent[option.event];
									const resource = controller.allSfx.find(
										({ uid }) => uid === resourceUid,
									);
									const playing =
										resourceUid !== undefined &&
										controller.activeResourceUid === resourceUid &&
										controller.playing;
									const pending =
										controller.assignmentPending &&
										controller.assigningEvent === option.event;
									return (
										<div
											key={option.event}
											className="ak-list-row grid min-w-0 grid-cols-[minmax(0,1fr)_5.5rem] items-center gap-3 px-4 py-3 data-[ui-drop-target=true]:outline-2 data-[ui-drop-target=true]:-outline-offset-2 data-[ui-drop-target=true]:outline-accent"
											{...readDataUiFn({
												dataUi: "StudioSfxSlot",
												state: {
													assigned: resourceUid !== undefined,
													dropTarget:
														canDrop &&
														controller.hoveredEvent === option.event,
												},
											})}
											data-event={option.event}
											onDragOver={(event) => {
												if (!canDrop) return;
												event.preventDefault();
												event.dataTransfer.dropEffect = "copy";
												controller.setHoveredEventFn(option.event);
											}}
											onDragLeave={(event) => {
												if (
													!(event.relatedTarget instanceof Node) ||
													!event.currentTarget.contains(
														event.relatedTarget,
													)
												)
													controller.setHoveredEventFn(undefined);
											}}
											onDrop={(event) => {
												event.preventDefault();
												controller.dropResourceFn(option.event);
											}}
										>
											<div className="min-w-0">
												<p className="font-semibold">{option.label}</p>
												<p className="mt-0.5 text-xs text-muted">
													{option.description}
												</p>
												{resourceUid === undefined ? (
													<p className="mt-2 h-5 text-sm leading-5 text-muted">
														Unassigned
													</p>
												) : (
													<LinkButton
														data-action={`show sfx ${resourceUid}`}
														className="mt-2 flex h-5 w-fit max-w-full items-center gap-1 text-sm leading-5"
														data-ui="StudioSfxReveal"
														onClick={() =>
															controller.revealResourceFn(resourceUid)
														}
													>
														<span className="truncate">
															{resource?.title ?? resourceUid}
														</span>
														<ChevronRight className="size-4 shrink-0" />
													</LinkButton>
												)}
											</div>
											<div className="flex items-center justify-end gap-2">
												{pending ? (
													<LoaderCircle className="size-4 animate-spin text-accent" />
												) : null}
												{resourceUid === undefined ? null : (
													<>
														<LinkButton
															data-action={`${playing ? "pause" : "play"} sfx ${resourceUid}`}
															className="grid size-9 shrink-0 place-items-center text-foreground"
															data-ui="StudioSfxSlotPlayback"
															onClick={() =>
																controller.togglePlaybackFn(
																	resourceUid,
																)
															}
														>
															{playing ? (
																<Pause className="size-4" />
															) : (
																<Play className="size-4" />
															)}
														</LinkButton>
														<StudioClearButton
															data-action={`clear sfx event ${option.event}`}
															disabled={blocked}
															data-ui="StudioSfxUnassign"
															title="Clear"
															onClick={() =>
																controller.assignResourceFn(
																	option.event,
																	undefined,
																)
															}
														/>
													</>
												)}
											</div>
										</div>
									);
								})}
						</div>
					</section>
				))}
		</div>
	);
};
