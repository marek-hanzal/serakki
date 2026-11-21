import { createFileRoute, createLazyRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/_app/studio/$projectId/audio/$audioType/")({}).lazy(
	async () => {
		const [{ StudioMusicManager }, { StudioSfxManager }] = await Promise.all([
			import("~studio/music-authoring/ui/StudioMusicManager"),
			import("~studio/sfx-authoring/ui/StudioSfxManager"),
		]);
		return createLazyRoute("/_app/studio/$projectId/audio/$audioType/")({
			component: () => {
				const { audioType } = Route.useParams();
				switch (audioType) {
					case "music":
						return <StudioMusicManager />;
					case "sfx":
						return <StudioSfxManager />;
					default:
						return audioType satisfies never;
				}
			},
		});
	},
);
