import { useRouter } from "@tanstack/react-router";
import { match, P } from "ts-pattern";
import { SpaceSectionOptions } from "~studio/space-authoring/constant/SpaceSectionOptions";
import type { useRouteVisit } from "~studio/authoring-shell/ui/useRouteVisit";
import { useSectionShortcuts } from "~studio/studio-control/ui/useSectionShortcuts";

export namespace useSpaceSectionBarController {
	export type Props = {
		readonly projectId: string;
	} & (
		| {
				readonly destination: "new";
				readonly spaceUid?: never;
		  }
		| {
				readonly destination: "detail" | "form";
				readonly spaceUid: number;
		  }
	);

	export interface Output {
		readonly options: readonly {
			readonly value: string;
			readonly label: string;
			readonly shortcut: string;
		}[];
		readonly navigation:
			| {
					readonly to: "/studio/$projectId/spaces/new/$sectionId";
					readonly params: {
						readonly projectId: string;
					};
			  }
			| {
					readonly to:
						| "/studio/$projectId/spaces/$spaceUid/detail/$sectionId"
						| "/studio/$projectId/spaces/$spaceUid/form/$sectionId";
					readonly params: {
						readonly projectId: string;
						readonly spaceUid: number;
					};
			  };
	}
}

const readVisitPathFn = (
	destination: useSpaceSectionBarController.Props["destination"],
): useRouteVisit.Route["path"] => {
	switch (destination) {
		case "new":
			return "/studio/$projectId/spaces/new";
		case "form":
			return "/studio/$projectId/spaces/$spaceUid/form";
		case "detail":
			return "/studio/$projectId/spaces/$spaceUid/detail/$sectionId";
		default:
			return destination satisfies never;
	}
};

/** Owns section shortcuts for one routed space lifetime, retaining drafts across section changes. */
export const useSpaceSectionBarController = (
	props: useSpaceSectionBarController.Props,
): useSpaceSectionBarController.Output => {
	const { projectId, destination } = props;
	const router = useRouter();
	const options = [
		...SpaceSectionOptions,
		...(destination === "detail"
			? [
					{
						value: "delete",
						label: "Delete",
						shortcut: "d",
					},
				]
			: []),
	];
	const navigation = match<
		useSpaceSectionBarController.Props,
		useSpaceSectionBarController.Output["navigation"]
	>(props)
		.with(
			{
				destination: "new",
			},
			() => ({
				to: "/studio/$projectId/spaces/new/$sectionId",
				params: {
					projectId,
				},
			}),
		)
		.with(
			{
				destination: "detail",
				spaceUid: P.select(),
			},
			(spaceUid) => ({
				to: "/studio/$projectId/spaces/$spaceUid/detail/$sectionId",
				params: {
					projectId,
					spaceUid,
				},
			}),
		)
		.with(
			{
				destination: "form",
				spaceUid: P.select(),
			},
			(spaceUid) => ({
				to: "/studio/$projectId/spaces/$spaceUid/form/$sectionId",
				params: {
					projectId,
					spaceUid,
				},
			}),
		)
		.exhaustive();
	useSectionShortcuts({
		options,
		// Form/New retain the draft across sections; a waiting identity or mode replacement retires it.
		route: {
			path: readVisitPathFn(destination),
			params: navigation.params,
		},
		onSelectFn: (option) =>
			void router.navigate({
				to: navigation.to,
				params: {
					...navigation.params,
					sectionId: option.value,
				},
			}),
	});
	return {
		options,
		navigation,
	};
};
