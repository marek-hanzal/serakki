import { useStudioEntry } from "~/studio-entry/ui/useStudioEntry";
import type { ReactNode } from "react";
import { useTemplateSectionBarController } from "~/template-authoring/ui/useTemplateSectionBarController";
import { StudioPageHelp } from "~/authoring-shell/ui/StudioPageHelp";
import { StudioSectionBar } from "~/authoring-shell/ui/StudioSectionBar";
import { Mx } from "~/translation/ui/Mx";
import { useTranslator } from "~/translation/ui/useTranslator";
import { sectionLinkClassName } from "~/ui/constant/sectionLinkClassName";
import { LinkButtonLink } from "~/ui/ui/LinkButtonLink";
import { ShortcutLabel } from "~/ui/ui/ShortcutLabel";

type TemplateSectionBarProps = useTemplateSectionBarController.Props & {
	readonly actions?: ReactNode;
	readonly section: "general" | "board" | "delete";
};

export const TemplateSectionBar = (props: TemplateSectionBarProps) => {
	const studioEntry = useStudioEntry();

	const { actions } = props;
	const translator = useTranslator();
	const { options, navigation } = useTemplateSectionBarController(props);
	return (
		<StudioSectionBar
			actions={actions}
			help={
				<StudioPageHelp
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
		</StudioSectionBar>
	);
};
