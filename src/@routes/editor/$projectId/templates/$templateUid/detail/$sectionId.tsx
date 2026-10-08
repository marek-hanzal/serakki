import { Result } from "effect";
import { encodeRouteIdFn } from "~/application-shell/fn/encodeRouteIdFn";
import { decodeRouteIdFn } from "~/application-shell/fn/decodeRouteIdFn";
import { match } from "ts-pattern";
import { createFileRoute, getRouteApi, redirect } from "@tanstack/react-router";
import { TemplateDetail } from "~/template-authoring/ui/TemplateDetail";
export const Route = createFileRoute("/editor/$projectId/templates/$templateUid/detail/$sectionId")(
	{
		params: {
			parse: ({ templateUid, sectionId }) => ({
				sectionId,
				templateUid: Result.getOrThrowWith(
					decodeRouteIdFn(templateUid),
					(message) => new Error(message),
				),
			}),
			stringify: ({ templateUid, sectionId }) => ({
				sectionId,
				templateUid: encodeRouteIdFn(templateUid),
			}),
		},
		beforeLoad: ({ params }) => {
			if (
				[
					"general",
					"board",
					"delete",
				].includes(params.sectionId)
			)
				return;
			throw redirect({
				to: "/editor/$projectId/templates/$templateUid/detail/$sectionId",
				params: {
					...params,
					sectionId: "general",
				},
				replace: true,
			});
		},
		component: () => {
			const { templateUid, sectionId } = getRouteApi(
				"/editor/$projectId/templates/$templateUid/detail/$sectionId",
			).useParams();
			return (
				<TemplateDetail
					key={templateUid}
					templateUid={templateUid}
					section={match(sectionId)
						.with("board", () => "board" as const)
						.with("delete", () => "delete" as const)
						.otherwise(() => "general" as const)}
				/>
			);
		},
	},
);
