import { useRouter } from "@tanstack/react-router";
import { match, P } from "ts-pattern";
import { useStudioEntry } from "~studio/studio-entry/ui/useStudioEntry";
import { SpaceSectionOptions } from "~studio/space-authoring/constant/SpaceSectionOptions";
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
					readonly to: "./spaces/new/$sectionId";
					readonly params: {
						readonly projectId: string;
					};
			  }
			| {
					readonly to:
						| "./spaces/$spaceUid/detail/$sectionId"
						| "./spaces/$spaceUid/form/$sectionId";
					readonly params: {
						readonly projectId: string;
						readonly spaceUid: number;
					};
			  };
	}
}

/** Owns section shortcuts for one routed space lifetime, retaining drafts across section changes. */
export const useSpaceSectionBarController = (
	props: useSpaceSectionBarController.Props,
): useSpaceSectionBarController.Output => {
	const studioEntry = useStudioEntry();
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
				to: "./spaces/new/$sectionId",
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
				to: "./spaces/$spaceUid/detail/$sectionId",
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
				to: "./spaces/$spaceUid/form/$sectionId",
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
			path: match(destination)
				.with("new", () => "./spaces/new")
				.with("form", () => "./spaces/$spaceUid/form")
				.with("detail", () => "./spaces/$spaceUid/detail/$sectionId")
				.exhaustive(),
			params: navigation.params,
		},
		onSelectFn: (option) =>
			void router.navigate({
				from: studioEntry,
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
