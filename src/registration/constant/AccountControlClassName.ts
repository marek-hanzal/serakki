/** Login, registration and their outcomes share these exact account controls and reserved geometry. */
export const accountControlClassName = {
	form: "relative min-h-151 text-ink scheme-light [view-transition-name:serakki-account-form]",
	heading:
		"m-0 min-h-[2lh] font-display text-[46px] leading-[1.02] font-[750] tracking-[-0.055em] max-[1280px]:text-4xl",
	intro: "mt-5 mb-[27px] max-w-[310px] text-sm leading-[1.65] text-muted-paper max-[1280px]:mt-4 max-[1280px]:mb-[22px] max-[1280px]:text-[13px]",
	emailLabel: "mb-2 block text-xs leading-[1.6] font-bold",
	email: "h-13 w-full rounded-account-control border border-border-paper bg-input-paper px-[15px] text-base leading-[1.6] text-ink transition-[border-color,box-shadow] duration-160 placeholder:text-muted-paper/70 focus:border-accent-paper focus:shadow-[0_0_0_3px_var(--color-border-accent)] focus:outline-none",
	primary:
		"flex min-h-16 w-full items-center justify-between gap-5 rounded-account-control border border-accent-paper bg-accent px-6 py-4 font-display text-lg leading-[1.6] font-[750] text-ink shadow-action no-underline transition-colors duration-160 hover:bg-accent-hover hover:text-ink disabled:cursor-wait disabled:transform-none disabled:opacity-70",
	secondary:
		"text-center text-xs leading-[1.6] text-muted-paper underline underline-offset-3 hover:text-accent-paper",
	link: "underline underline-offset-3 hover:text-accent-paper",
	licenseNote: "mt-[17px] mb-0 text-center text-sm leading-[1.65] text-ink",
	actionIcon: "size-7 shrink-0 text-current",
} as const;
