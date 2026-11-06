import { Markdown } from "~/ui/ui/Markdown";
import { useStudioEntry } from "~/studio-entry/ui/useStudioEntry";
import { Music, Pause, Play } from "lucide-react";
import { StudioAudioPreviewPlayer } from "~/audio-authoring/ui/StudioAudioPreviewPlayer";
import { StudioSearchCombobox } from "~/studio-control/ui/StudioSearchCombobox";
import { LinkButtonLink } from "~/ui/ui/LinkButtonLink";
import { Fact } from "~/ui/ui/Fact";
import { FactList } from "~/ui/ui/FactList";
import { StudioInfoTooltip } from "~/studio-control/ui/StudioInfoTooltip";
import { readDataUiFn } from "~/ui/fn/readDataUiFn";
import { useStudioMusicSelectionController } from "~/music-authoring/ui/useStudioMusicSelectionController";
import type { ReactNode } from "react";

const musicHelp =
	"Choose music to set the mood while the player explores this item's detail. Use **Play** to listen before choosing.\n\nThe music fades in gently and keeps playing while the detail is open. Each repeat starts somewhere different in the track, so it doesn't always sound the same.\n\nWhen the player closes the detail, the previous music picks up where it left off. Opening another item switches to that item's music, or returns to the regular playlist if none is set.\n\nLeave **Music** empty to keep the regular playlist playing.\n";

interface StudioMusicSelectionProps extends useStudioMusicSelectionController.Props {
	readonly error?: string;
	readonly summaryAside?: ReactNode;
}

/** Selects an item-detail track with one shared preview session for options and the selected track. */
export const StudioMusicSelection = ({
	resourceUid,
	onChangeFn,
	error,
	summaryAside,
}: StudioMusicSelectionProps) => {
	const studioEntry = useStudioEntry();

	const {
		projectId,
		options,
		searchFn,
		selected,
		selectedActive,
		preview,
		chooseMusicFn,
		seekSelectedFn,
		toggleSelectedFn,
	} = useStudioMusicSelectionController({
		resourceUid,
		onChangeFn,
	});
	return (
		<div
			className="grid gap-4 data-[ui-read-only=true]:gap-1"
			{...readDataUiFn({
				dataUi: "StudioMusicSelection",
				state: {
					readOnly: onChangeFn === undefined,
				},
			})}
		>
			{onChangeFn === undefined ? (
				<FactList columns={summaryAside === undefined ? 1 : 2}>
					<Fact
						label="Music"
						labelSuffix={
							<StudioInfoTooltip content={<Markdown>{musicHelp}</Markdown>} />
						}
						value={
							selected === undefined ? (
								"Global playlist"
							) : (
								<LinkButtonLink
									data-action={`open music ${selected.uid}`}
									from={studioEntry}
									to="./music/$resourceUid/$sectionId"
									params={{
										projectId,
										resourceUid: selected.uid,
										sectionId: "view",
									}}
								>
									{selected.title ?? selected.uid}
								</LinkButtonLink>
							)
						}
					/>
					{summaryAside}
				</FactList>
			) : (
				<StudioSearchCombobox
					label="Music"
					clearLabel="Clear"
					description={<Markdown>{musicHelp}</Markdown>}
					placeholder="Global playlist"
					emptyLabel="No matching music"
					emptyIcon={Music}
					emptyDescription="Import music in Audio → Tracks, then return here to choose a track."
					displaySelectedLabel
					value={resourceUid ?? ""}
					options={options}
					searchFn={searchFn}
					error={error}
					onChangeFn={chooseMusicFn}
					renderPreviewFn={() => <Music className="size-4 shrink-0 text-accent" />}
					renderOptionContentFn={(option) => (
						<span className="flex min-w-0 flex-1 items-center gap-3">
							<span className="min-w-0 flex-1 truncate text-sm font-semibold">
								{option.label}
							</span>
							<span
								className="grid size-8 shrink-0 place-items-center text-foreground"
								data-ui="StudioMusicOptionPlayback"
								onClick={(event) => {
									event.stopPropagation();
									preview.togglePlaybackFn(option.id);
								}}
							>
								{preview.activeResourceUid === option.id && preview.playing ? (
									<Pause className="size-4" />
								) : (
									<Play className="size-4" />
								)}
							</span>
						</span>
					)}
				/>
			)}
			<StudioAudioPreviewPlayer
				fill
				trackName={selected?.title ?? selected?.uid}
				disabled={selected === undefined}
				placeholder={
					selected === undefined ? "Choose a track to listen to it here." : undefined
				}
				error={preview.playbackError}
				progress={selected !== undefined && selectedActive ? preview.playbackProgress : 0}
				playing={selected !== undefined && selectedActive && preview.playing}
				seekFn={seekSelectedFn}
				toggleFn={toggleSelectedFn}
			/>
		</div>
	);
};
