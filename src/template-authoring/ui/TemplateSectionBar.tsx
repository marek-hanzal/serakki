import { useStudioEntry } from "~/editor-entry/ui/StudioEntry";
import { resolvePath, useRouter } from "@tanstack/react-router";
import { useLayoutEffect, useMemo, type ReactNode } from "react";
import { match } from "ts-pattern";
import { EditorPageHelp } from "~/authoring-shell/ui/EditorPageHelp";
import { EditorSectionBar } from "~/authoring-shell/ui/EditorSectionBar";
import { useEditorShellNavigation } from "~/authoring-shell/ui/EditorShell";
import { Mx } from "~/translation/ui/Mx";
import { useTranslator } from "~/translation/ui/useTranslator";
import { sectionLinkClassName } from "~/ui/constant/SectionLinkClassName";
import { LinkButtonLink } from "~/ui/ui/LinkButton";
import { ShortcutLabel } from "~/ui/ui/ShortcutLabel";
import { useSectionShortcuts } from "~/ui/ui/useSectionShortcuts";

type TemplateSectionBarProps = {
	readonly actions?: ReactNode;
	readonly projectId: string;
	readonly section: "general" | "board" | "delete";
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

export const TemplateSectionBar = (props: TemplateSectionBarProps) => {
	const studioEntry = useStudioEntry();

	const { actions, projectId, destination } = props;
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
	return (
		<EditorSectionBar
			actions={actions}
			help={
				<EditorPageHelp
					title={translator.textFn("Templates")}
					content={<Mx label="Templates help" />}
				/>
			}
		>
			{options.map((option) => (
				<LinkButtonLink
					data-action={`open template section ${option.value}`}
					from={studioEntry}
					key={option.value}
					to={navigation.to}
					params={{
						...navigation.params,
						sectionId: option.value,
					}}
					activeOptions={{
						exact: true,
					}}
					activeProps={{
						"data-ui-selected": true,
					}}
					className={sectionLinkClassName}
				>
					<ShortcutLabel
						label={option.label}
						shortcut={option.shortcut}
					/>
				</LinkButtonLink>
			))}
		</EditorSectionBar>
	);
};
