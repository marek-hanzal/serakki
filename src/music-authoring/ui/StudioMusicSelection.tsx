import { useStudioEntry } from "~/studio-entry/ui/useStudioEntry";
import { Pause, Play, Trash2 } from "lucide-react";
import { StudioAudioPreviewPlayer } from "~/audio-authoring/ui/StudioAudioPreviewPlayer";
import { StudioSearchCombobox } from "~/studio-control/ui/StudioSearchCombobox";
import { LinkButton } from "~/ui/ui/LinkButton";
import { LinkButtonLink } from "~/ui/ui/LinkButtonLink";
import { Fact } from "~/ui/ui/Fact";
import { FactList } from "~/ui/ui/FactList";
import { useTranslator } from "~/translation/ui/useTranslator";
import { Mx } from "~/translation/ui/Mx";
import { StudioInfoTooltip } from "~/studio-control/ui/StudioInfoTooltip";
import { readDataUiFn } from "~/ui/fn/readDataUiFn";
import { useStudioMusicSelectionController } from "~/music-authoring/ui/useStudioMusicSelectionController";

interface StudioMusicSelectionProps extends useStudioMusicSelectionController.Props {
	readonly error?: string;
}

/** Selects an item-detail track with one shared preview session for options and the selected track. */
export const StudioMusicSelection = ({
	resourceUid,
	onChangeFn,
	error,
}: StudioMusicSelectionProps) => {
	const studioEntry = useStudioEntry();

	const translator = useTranslator();
	const {
		projectId,
		options,
		searchFn,
		selected,
		selectedActive,
		preview,
		chooseMusicFn,
		clearMusicFn,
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
				<FactList columns={1}>
					<Fact
						label={translator.textFn("Music")}
						labelSuffix={
							<StudioInfoTooltip content={<Mx label="Item detail music help" />} />
						}
						value={
							selected === undefined ? (
								translator.textFn("Global playlist")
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
				</FactList>
			) : (
				<div className="flex items-end gap-2">
					<div className="min-w-0 flex-1">
						<StudioSearchCombobox
							label={translator.textFn("Music")}
							description={<Mx label="Item detail music help" />}
							placeholder={translator.textFn("Global playlist")}
							emptyLabel={translator.textFn("No matching music")}
							displaySelectedLabel
							value={resourceUid ?? ""}
							options={options}
							searchFn={searchFn}
							error={error}
							onChangeFn={chooseMusicFn}
							renderPreviewFn={() => null}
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
										{preview.activeResourceUid === option.id &&
										preview.playing ? (
											<Pause className="size-4" />
										) : (
											<Play className="size-4" />
										)}
									</span>
								</span>
							)}
						/>
					</div>
					{resourceUid === undefined ? null : (
						<LinkButton
							data-action="clear music selection"
							className="grid size-10 shrink-0 place-items-center"
							title={translator.textFn("Clear")}
							onClick={clearMusicFn}
						>
							<Trash2 className="size-4" />
						</LinkButton>
					)}
				</div>
			)}
			<StudioAudioPreviewPlayer
				fill
				trackName={selected?.title ?? selected?.uid}
				disabled={selected === undefined}
				placeholder={
					selected === undefined
						? translator.textFn("Choose a track to listen to it here.")
						: undefined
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
