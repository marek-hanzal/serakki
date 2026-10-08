import { EditorAudioResourceRouteParams } from "~/audio-authoring/route/EditorAudioResourceRouteParams";
import { match } from "ts-pattern";
import { createFileRoute, getRouteApi, redirect } from "@tanstack/react-router";
import { EditorAudioResourceDetail } from "~/audio-authoring/ui/EditorAudioResourceDetail";
export const Route = createFileRoute("/editor/$projectId/sfx/$resourceUid/$sectionId")({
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
				to: "/editor/$projectId/sfx/$resourceUid/$sectionId",
				params: {
					...params,
					sectionId: "view",
				},
				replace: true,
			});
	},
	component: () => {
		const { resourceUid, sectionId } = getRouteApi(
			"/editor/$projectId/sfx/$resourceUid/$sectionId",
		).useParams();
		return (
			<EditorAudioResourceDetail
				key={`${resourceUid}:${sectionId}`}
				type="sfx"
				resourceUid={resourceUid}
				section={match(sectionId)
					.with("edit", () => "edit" as const)
					.with("delete", () => "delete" as const)
					.otherwise(() => "view" as const)}
			/>
		);
	},
});
