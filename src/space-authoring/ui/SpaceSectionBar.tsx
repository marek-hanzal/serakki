import type { SpaceSection } from "~/space-authoring/type/SpaceSection";
import { SpaceHelp } from "~/space-authoring/ui/SpaceHelp";

import { useStudioEntry } from "~/studio-entry/ui/useStudioEntry";
import type { ReactNode } from "react";
import { useSpaceSectionBarController } from "~/space-authoring/ui/useSpaceSectionBarController";

import { StudioSectionBar } from "~/authoring-shell/ui/StudioSectionBar";

import { sectionLinkClassName } from "~/ui/constant/sectionLinkClassName";
import { LinkButtonLink } from "~/ui/ui/LinkButtonLink";
import { ShortcutLabel } from "~/ui/ui/ShortcutLabel";

type SpaceSectionBarProps = useSpaceSectionBarController.Props & {
	readonly actions?: ReactNode;
	readonly section: SpaceSection | "delete";
};

export const SpaceSectionBar = (props: SpaceSectionBarProps) => {
	const studioEntry = useStudioEntry();

	const { actions } = props;
	const { options, navigation } = useSpaceSectionBarController(props);
	return (
		<StudioSectionBar
			actions={actions}
			help={<SpaceHelp />}
		>
			{options.map((option) => (
				<LinkButtonLink
					data-action={`open space section ${option.value}`}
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
