import { useStudioEntry } from "~/editor-entry/ui/useStudioEntry";
import { ShortcutLabel } from "~/ui/ui/ShortcutLabel";
import { formatForDisplay } from "@tanstack/react-hotkeys";
import { useTranslator } from "~/translation/ui/useTranslator";
import { sectionLinkClassName } from "~/ui/constant/sectionLinkClassName";
import { LinkButtonLink } from "~/ui/ui/LinkButtonLink";
import { Tooltip } from "~/ui/ui/Tooltip";
import type { SectionDescriptor } from "~/item-authoring/type/SectionDescriptor";

const activeProps = {
	"data-ui-selected": true,
} as const;
const inactiveProps = {
	"data-ui-selected": false,
} as const;

export const SectionLink = ({
	defaultTitle,
	destination = "form",
	create,
	itemUid,
	projectId,
	resourceUid,
	section,
}: {
	readonly defaultTitle?: string;
	readonly destination?: "detail" | "form";
	readonly create?: boolean;
	readonly itemUid: string;
	readonly projectId: string;
	readonly resourceUid?: string;
	readonly section: SectionDescriptor;
}) => {
	const studioEntry = useStudioEntry();

	const translator = useTranslator();
	const label = translator.textFn(section.label);
	const link = (
		<LinkButtonLink
			data-action={`${destination === "form" ? "edit" : "open"} item ${itemUid} ${section.id}`}
			from={studioEntry}
			to={
				destination === "detail"
					? "./editor/items/$itemUid/detail/$sectionId"
					: "./editor/items/$itemUid/form/$sectionId"
			}
			params={{
				projectId,
				itemUid,
				sectionId: section.id,
			}}
			search={{
				...(defaultTitle === undefined
					? {}
					: {
							defaultTitle,
						}),
				...(create === undefined
					? {}
					: {
							create,
						}),
				...(resourceUid === undefined
					? {}
					: {
							resourceUid,
						}),
			}}
			activeProps={activeProps}
			inactiveProps={inactiveProps}
			className={sectionLinkClassName}
		>
			<ShortcutLabel
				label={label}
				shortcut={section.shortcut}
			/>
		</LinkButtonLink>
	);
	if (section.shortcut === undefined) return link;
	return (
		<Tooltip
			content={`${label} · ${formatForDisplay({
				key: section.shortcut,
			})}`}
			placement="bottom"
		>
			{link}
		</Tooltip>
	);
};
