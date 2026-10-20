import { resolvePath, useRouter } from "@tanstack/react-router";
import { useLayoutEffect, useMemo } from "react";
import { match } from "ts-pattern";
import { useEditorShellNavigation } from "~/authoring-shell/ui/useEditorShellNavigation";
import { useStudioEntry } from "~/editor-entry/ui/useStudioEntry";
import { useTranslator } from "~/translation/ui/useTranslator";
import { useSectionShortcuts } from "~/ui/ui/useSectionShortcuts";

export namespace useTemplateSectionBarController {
	export type Props = {
		readonly projectId: string;
	} & (
		| {
				readonly destination: "new";
				readonly templateUid?: never;
		  }
		| {
				readonly destination: "detail" | "form";
				readonly templateUid: string;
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
					readonly to: "./templates/new/$sectionId";
					readonly params: {
						readonly projectId: string;
					};
			  }
			| {
					readonly to:
						| "./templates/$templateUid/detail/$sectionId"
						| "./templates/$templateUid/form/$sectionId";
					readonly params: {
						readonly projectId: string;
						readonly templateUid: string;
					};
			  };
	}
}

/** Owns section shortcuts for one routed template lifetime, retaining drafts across section changes. */
export const useTemplateSectionBarController = (
	props: useTemplateSectionBarController.Props,
): useTemplateSectionBarController.Output => {
	const studioEntry = useStudioEntry();
	const { projectId, destination } = props;
	const translator = useTranslator();
	const router = useRouter();
	const shellNavigation = useEditorShellNavigation();
	const owner = useMemo(
		() => ({
			active: false,
		}),
		[
			projectId,
			props.templateUid,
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
		{
			value: "general",
			label: translator.textFn("General"),
			shortcut: "g",
		},
		{
			value: "board",
			label: translator.textFn("Board"),
			shortcut: "b",
		},
		...(destination === "detail"
			? [
					{
						value: "delete",
						label: translator.textFn("Delete"),
						shortcut: "d",
					},
				]
			: []),
	];
	const navigation =
		props.destination === "new"
			? {
					to: "./templates/new/$sectionId" as const,
					params: {
						projectId,
					},
				}
			: {
					to:
						props.destination === "detail"
							? ("./templates/$templateUid/detail/$sectionId" as const)
							: ("./templates/$templateUid/form/$sectionId" as const),
					params: {
						projectId,
						templateUid: props.templateUid,
					},
				};
	useSectionShortcuts({
		enabled: shellNavigation.enabled,
		options,
		onSelectFn: (option) => {
			if (!owner.active || !shellNavigation.enabled || !shellNavigation.canNavigateFn())
				return;
			const routeId = resolvePath(
				studioEntry,
				match(destination)
					.with("new", () => "./templates/new" as const)
					.with("form", () => "./templates/$templateUid/form" as const)
					.with("detail", () => "./templates/$templateUid/detail/$sectionId" as const)
					.exhaustive(),
				"preserve",
			);
			// Form/New retain the draft across sections; a waiting identity or mode replacement retires it.
			if (
				!router
					.matchRoutes(router.state.location)
					.some(
						(match) =>
							match.routeId === routeId &&
							"projectId" in match.params &&
							match.params.projectId === projectId &&
							(destination === "new" ||
								("templateUid" in match.params &&
									match.params.templateUid === props.templateUid)),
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
