/** Shared segment presentation; each group owns selection and projects invalid state on its frame. */
export const segmentedControlClassName = {
	frame: "group/segmented min-w-0 overflow-x-auto rounded-lg bg-canvas/70",
	option: "relative inline-flex shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-none border border-control-border bg-secondary-subtle font-semibold text-muted transition-[background-color,border-color,color,opacity] duration-[var(--ak-list-row-transition-duration)] ease-[var(--ak-list-row-transition-easing)] group-data-[ui-invalid=true]/segmented:border-control-invalid enabled:hover:z-2 enabled:hover:bg-secondary-hover enabled:hover:text-secondary-foreground group-data-[ui-invalid=false]/segmented:enabled:hover:border-control-selected data-[ui-selected=true]:enabled:hover:bg-secondary-selected data-[ui-selected=true]:z-1 group-data-[ui-invalid=false]/segmented:data-[ui-selected=true]:border-control-selected data-[ui-selected=true]:bg-secondary-selected data-[ui-selected=true]:text-secondary-foreground data-[ui-pending=true]:cursor-progress data-[ui-pending=true]:opacity-60 data-[ui-disabled=true]:cursor-not-allowed data-[ui-disabled=true]:opacity-50",
	optionSize: {
		compact: "min-h-9 px-3 py-1.5 text-xs",
		default: "h-full min-h-0 px-3 py-0 text-sm",
		large: "h-full min-h-0 px-4 py-0 text-sm",
	},
	frameSize: {
		compact: "",
		default: "h-[var(--ak-control-min-height)] min-h-[var(--ak-control-min-height)]",
		large: "h-12 min-h-12",
	},
} as const;
