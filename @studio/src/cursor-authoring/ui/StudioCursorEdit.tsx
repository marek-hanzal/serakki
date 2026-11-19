import { StudioSectionTitle } from "~studio/authoring-shell/ui/StudioSectionTitle";
import { CursorSlotLabels } from "~/game-config/constant/CursorSlotLabels";
import { createClientOnlyFn } from "@tanstack/react-start";
import { ResourceReferenceControl } from "~studio/authoring-form/ui/ResourceReferenceControl";
import { useResourceUrl } from "~studio/authoring-session/ui/useResourceUrl";
import { useStudioProject } from "~studio/authoring-session/ui/useStudioProject";
import { StudioHistoryBackButton } from "~studio/authoring-shell/ui/StudioHistoryBackButton";
import { StudioCursorSections } from "~studio/cursor-authoring/ui/StudioCursorSections";
import { useStudioCursorEditController } from "~studio/cursor-authoring/ui/useStudioCursorEditController";
import { BuiltinGameCursors } from "~/game-scene/constant/BuiltinGameCursors";
import { MediaImage } from "~/resource-delivery/ui/MediaImage";
import { StudioFormSectionPage } from "~studio/studio-control/ui/StudioFormSectionPage";
import { useStudioEntry } from "~studio/studio-entry/ui/useStudioEntry";

const readHotspotPercentFn = (pointer: number, start: number, size: number) =>
	Math.round(Math.max(0, Math.min(100, ((pointer - start) / size) * 100)) * 100) / 100;

/** The routed form borrows Studio's Save, Discard, locked controls and conflict presentation. */
export const StudioCursorEdit = createClientOnlyFn((props: useStudioCursorEditController.Props) => {
	const project = useStudioProject();
	const studioEntry = useStudioEntry();
	const controller = useStudioCursorEditController(props);
	const cursor = controller.value;
	const builtin = BuiltinGameCursors[props.cursorId];
	const resourceUrl = useResourceUrl(cursor?.artwork);
	const url = cursor === undefined ? builtin.url : resourceUrl;
	const hotspot = cursor ?? builtin;
	const builtIn = cursor === undefined;
	return (
		<StudioFormSectionPage
			confirmation={controller.confirmation}
			discardFn={controller.discardFn}
			discardLetterEnabled={false}
			error={controller.error}
			saveEnabled={controller.dirty && controller.canSave}
			saveFn={controller.saveFn}
			saving={controller.pending}
			title={
				<StudioSectionTitle
					section="Cursor"
					name={CursorSlotLabels[props.cursorId]}
				/>
			}
			leading={
				<StudioHistoryBackButton
					from={studioEntry}
					to="./cursors"
					params={{
						projectId: project.projectId,
					}}
				/>
			}
			secondaryNavigation={
				<StudioCursorSections
					cursorId={props.cursorId}
					disabled={controller.pending}
				/>
			}
		>
			<div
				data-ui="StudioCursorEdit"
				className="grid w-full min-w-0 gap-4"
			>
				<ResourceReferenceControl
					label="Artwork"
					description="Leave Artwork empty to use the built-in cursor."
					emptyLabel="No artwork matches this search."
					resourceType="artwork"
					value={cursor?.artwork ?? 0}
					onChangeFn={controller.setArtworkFn}
					showSelectedPreview={false}
				/>
				<p className="text-sm text-muted">
					{builtIn
						? "Choose Artwork to set the point used for clicking, such as an arrow tip."
						: "Click the preview to choose where clicks should register, usually the tip of an arrow."}
				</p>
				<button
					type="button"
					data-action="set cursor hotspot"
					data-ui="StudioCursorHotspotPreview"
					disabled={builtIn || url === undefined}
					className="relative block aspect-square w-96 max-w-full cursor-crosshair rounded-xl bg-canvas ring-1 ring-line disabled:cursor-default"
					onClick={(event) => {
						const bounds = event.currentTarget.getBoundingClientRect();
						if (bounds.width === 0 || bounds.height === 0) return;
						controller.setHotspotFn(
							readHotspotPercentFn(event.clientX, bounds.left, bounds.width),
							readHotspotPercentFn(event.clientY, bounds.top, bounds.height),
						);
					}}
				>
					{url === undefined ? null : (
						<MediaImage
							src={url}
							alt=""
							draggable={false}
							className="pointer-events-none absolute inset-0 size-full select-none object-contain"
						/>
					)}
					<span
						data-ui="StudioCursorHotspot"
						className="pointer-events-none absolute size-3 -translate-1/2 rounded-full border-2 border-foreground bg-accent shadow-lg"
						style={{
							left: `${hotspot.hotspotX}%`,
							top: `${hotspot.hotspotY}%`,
						}}
					/>
				</button>
				<p
					data-ui="StudioCursorHotspotCoordinates"
					className="font-mono text-sm text-muted"
				>
					Hotspot · X {hotspot.hotspotX}% · Y {hotspot.hotspotY}%
				</p>
			</div>
		</StudioFormSectionPage>
	);
});
