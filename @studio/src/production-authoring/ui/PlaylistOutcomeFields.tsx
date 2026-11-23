import type { z } from "zod";
import { ListMusic } from "lucide-react";
import type { PlaylistOutcomeSchema } from "~/outcome/schema/PlaylistOutcomeSchema";
import { useStudioProject } from "~studio/authoring-session/ui/useStudioProject";
import { useFormValidation } from "~studio/item-authoring/ui/useFormValidation";
import { readStudioFormValidationErrorFn } from "~studio/studio-control/fn/readStudioFormValidationErrorFn";
import { StudioSearchCombobox } from "~studio/studio-control/ui/StudioSearchCombobox";

export const PlaylistOutcomeFields = ({
	path,
	onChangeFn,
	value,
}: {
	readonly path: ReadonlyArray<PropertyKey>;
	readonly value: z.infer<typeof PlaylistOutcomeSchema>;
	readonly onChangeFn: (value: z.infer<typeof PlaylistOutcomeSchema>) => void;
}) => {
	const project = useStudioProject();

	const { issues: validationIssues } = useFormValidation(path);
	return (
		<StudioSearchCombobox
			label="Playlist"
			placeholder="Search playlists…"
			emptyLabel="No matching playlists"
			value={value.playlistUid}
			error={readStudioFormValidationErrorFn(validationIssues, "playlistUid")}
			options={Object.entries(project.config.music?.playlists ?? {}).map(
				([id, playlist]) => ({
					id: Number(id),
					label: playlist.title,
					meta:
						playlist.tracks.length === 0
							? "Silence · Empty playlist"
							: `Background music · ${playlist.tracks.length} tracks`,
					terms: [
						playlist.title,
					],
				}),
			)}
			onChangeFn={(playlistUid) =>
				onChangeFn({
					...value,
					playlistUid,
				})
			}
			renderPreviewFn={() => <ListMusic className="size-5 text-accent" />}
		/>
	);
};
