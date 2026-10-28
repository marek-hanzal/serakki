import { TemplateHelp } from "~/template-authoring/ui/TemplateHelp";

import { useStudioEntry } from "~/studio-entry/ui/useStudioEntry";
import type { ReactNode } from "react";
import { useTemplateSectionBarController } from "~/template-authoring/ui/useTemplateSectionBarController";

import { StudioSectionBar } from "~/authoring-shell/ui/StudioSectionBar";

import { sectionLinkClassName } from "~/ui/constant/sectionLinkClassName";
import { LinkButtonLink } from "~/ui/ui/LinkButtonLink";
import { ShortcutLabel } from "~/ui/ui/ShortcutLabel";

type TemplateSectionBarProps = useTemplateSectionBarController.Props & {
	readonly actions?: ReactNode;
	readonly section: "general" | "board" | "atmosphere" | "delete";
};

export const TemplateSectionBar = (props: TemplateSectionBarProps) => {
	const studioEntry = useStudioEntry();

	const { actions } = props;
	const { options, navigation } = useTemplateSectionBarController(props);
	return (
		<StudioSectionBar
			actions={actions}
			help={<TemplateHelp />}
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
