import { SpaceHelp } from "~studio/space-authoring/ui/SpaceHelp";

import { useStudioEntry } from "~studio/studio-entry/ui/useStudioEntry";
import type { ReactNode } from "react";
import { useSpaceSectionBarController } from "~studio/space-authoring/ui/useSpaceSectionBarController";

import { StudioSectionBar } from "~studio/authoring-shell/ui/StudioSectionBar";

import { sectionLinkClassName } from "~/primitive/constant/sectionLinkClassName";
import { LinkButtonLink } from "~/primitive/ui/LinkButtonLink";
import { ShortcutLabel } from "~studio/studio-control/ui/ShortcutLabel";

type SpaceSectionBarProps = useSpaceSectionBarController.Props & {
	readonly actions?: ReactNode;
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
