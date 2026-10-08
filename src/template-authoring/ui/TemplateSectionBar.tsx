import { useNavigate } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { EditorPageHelp } from "~/authoring-shell/ui/EditorPageHelp";
import { EditorSectionBar } from "~/authoring-shell/ui/EditorSectionBar";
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
	const { actions, projectId, destination } = props;
	const translator = useTranslator();
	const navigateFn = useNavigate();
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
					to: "/editor/$projectId/templates/new/$sectionId" as const,
					params: {
						projectId,
					},
				}
			: {
					to:
						props.destination === "detail"
							? ("/editor/$projectId/templates/$templateUid/detail/$sectionId" as const)
							: ("/editor/$projectId/templates/$templateUid/form/$sectionId" as const),
					params: {
						projectId,
						templateUid: props.templateUid,
					},
				};
	useSectionShortcuts({
		options,
		onSelectFn: (option) => {
			void navigateFn({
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
