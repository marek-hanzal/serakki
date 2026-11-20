import { sectionLinkClassName } from "~/primitive/constant/sectionLinkClassName";

export const studioSectionLinkAppearance = {
	className: sectionLinkClassName,
	activeOptions: {
		exact: true,
	},
	activeProps: {
		"data-ui-selected": true,
	},
	inactiveProps: {
		"data-ui-selected": false,
	},
} as const;
