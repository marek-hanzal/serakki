import { resolvePath, useRouter } from "@tanstack/react-router";
import { useLayoutEffect, useMemo } from "react";
import { isMatching, match, P } from "ts-pattern";
import { useStudioShellNavigation } from "~/authoring-shell/ui/useStudioShellNavigation";
import { useStudioEntry } from "~/studio-entry/ui/useStudioEntry";
import { SpaceSectionOptions } from "~/space-authoring/constant/SpaceSectionOptions";
import { useSectionShortcuts } from "~/ui/ui/useSectionShortcuts";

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
				readonly spaceUid: string;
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
						readonly spaceUid: string;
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
	const shellNavigation = useStudioShellNavigation();
	const owner = useMemo(
		() => ({
			active: false,
		}),
		[
			projectId,
			props.spaceUid,
			destination,
			shellNavigation.enabled,
			router,
			studioEntry,
		],
	);
	useLayoutEffect(() => {
		owner.active = true;
		return () => {
			owner.active = false;
		};
	}, [
		owner,
	]);
	const options = [
		...SpaceSectionOptions.filter(({ value }) => value !== "conditions"),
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
		enabled: shellNavigation.enabled,
		options,
		onSelectFn: (option) => {
			if (!owner.active || !shellNavigation.enabled || !shellNavigation.canNavigateFn())
				return;
			const routeId = resolvePath(
				studioEntry,
				match(destination)
					.with("new", () => "./spaces/new" as const)
					.with("form", () => "./spaces/$spaceUid/form" as const)
					.with("detail", () => "./spaces/$spaceUid/detail/$sectionId" as const)
					.exhaustive(),
				"preserve",
			);
			// Form/New retain the draft across sections; a waiting identity or mode replacement retires it.
			if (
				!router.matchRoutes(router.state.location).some(
					(match) =>
						match.routeId === routeId &&
						isMatching(
							{
								projectId,
							},
							match.params,
						) &&
						(destination === "new" ||
							isMatching(
								{
									spaceUid: props.spaceUid,
								},
								match.params,
							)),
				)
			)
				return;
			void router.navigate({
				from: studioEntry,
				to: navigation.to,
				params: {
					...navigation.params,
					sectionId: option.value,
				},
			});
		},
	});
	return {
		options,
		navigation,
	};
};
