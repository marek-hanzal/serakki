const shape = "rounded-[var(--ak-radius-3xl)_calc(var(--ak-radius-4xl)*3)]";

/** Canonical surfaces and action hierarchy for launcher and in-game menus. */
export const MenuStyle = {
	shape,
	// Named route snapshots need panel paint independent of the scene behind them.
	panel: `${shape} ${ModalStyle.frame} ${ModalStyle.surface}`,
	backdrop: "bg-canvas/50",
	action: "group inline-flex min-h-12 w-full items-center justify-start gap-3 rounded-lg px-4 py-3 text-left text-base font-medium text-muted no-underline hover:bg-accent/10 hover:text-accent hover:no-underline",
	primaryAction:
		"group min-h-16 w-full justify-between gap-4 rounded-xl px-6 py-4 text-xl shadow-none",
} as const;
import { ModalStyle } from "~/primitive/constant/ModalStyle";
