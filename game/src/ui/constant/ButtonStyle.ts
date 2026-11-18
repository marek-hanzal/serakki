/** Canonical action geometry and variant paint shared by native and routed controls. */
export const ButtonStyle = {
	base: "inline-flex min-h-[var(--ak-control-min-height)] items-center justify-center rounded-lg px-[var(--ak-control-padding-inline)] py-[var(--ak-control-padding-block)] text-center text-[var(--ak-control-font-size)] font-semibold transition-colors disabled:opacity-60 data-[ui-disabled=true]:opacity-60",
	variants: {
		default:
			"border border-transparent bg-surface/75 text-foreground shadow-lg hover:border-line-strong hover:bg-surface-raised active:bg-surface-raised disabled:hover:border-transparent disabled:hover:bg-surface/75 disabled:active:bg-surface/75 data-[ui-disabled=true]:hover:border-transparent data-[ui-disabled=true]:hover:bg-surface/75 data-[ui-disabled=true]:active:bg-surface/75",
		primary:
			"bg-accent font-[number:var(--ak-primary-action-font-weight)] text-primary-action-foreground text-shadow-primary-action shadow-lg hover:bg-accent-hover active:bg-accent-hover disabled:hover:bg-accent disabled:active:bg-accent data-[ui-disabled=true]:hover:bg-accent data-[ui-disabled=true]:active:bg-accent",
		danger: "bg-danger text-danger-contrast shadow-lg hover:opacity-90 active:opacity-80 disabled:hover:opacity-60 disabled:active:opacity-60 data-[ui-disabled=true]:hover:opacity-60 data-[ui-disabled=true]:active:opacity-60",
	},
} as const;
