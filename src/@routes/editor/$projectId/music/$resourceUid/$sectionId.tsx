import { EditorAudioResourceRouteParams } from "~/audio-authoring/route/EditorAudioResourceRouteParams";
import { match } from "ts-pattern";
import { createFileRoute, redirect, getRouteApi } from "@tanstack/react-router";
import { EditorAudioResourceDetail } from "~/audio-authoring/ui/EditorAudioResourceDetail";
export const Route = createFileRoute("/editor/$projectId/music/$resourceUid/$sectionId")({
	params: EditorAudioResourceRouteParams,
	beforeLoad: ({ params }) => {
		if (
			![
				"view",
				"edit",
				"delete",
			].includes(params.sectionId)
		)
			throw redirect({
				to: "/editor/$projectId/music/$resourceUid/$sectionId",
				params: {
					...params,
					sectionId: "view",
				},
				replace: true,
			});
	},
	component: () => {
		const { resourceUid, sectionId } = getRouteApi(
			"/editor/$projectId/music/$resourceUid/$sectionId",
		).useParams();
		return (
			<EditorAudioResourceDetail
				key={`${resourceUid}:${sectionId}`}
				type="music"
				resourceUid={resourceUid}
				section={match(sectionId)
					.with("edit", () => "edit" as const)
					.with("delete", () => "delete" as const)
					.otherwise(() => "view" as const)}
			/>
		);
	},
});
