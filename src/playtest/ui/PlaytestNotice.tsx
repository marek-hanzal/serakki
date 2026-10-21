import { ArrowUpRight, FlaskConical } from "lucide-react";
import { twMerge } from "tailwind-merge";

/** Account and public headers opt in; Game and Editor never inherit this notice. */
export function PlaytestNotice({ className }: { readonly className?: string }) {
	return (
		<div
			data-ui="PlaytestNotice"
			className={twMerge(
				"grid min-h-10 w-full grid-cols-[minmax(0,1fr)_auto] items-center gap-3 rounded-xl border border-[color:color-mix(in_srgb,var(--serakki-accent)_25%,transparent)] bg-[color:color-mix(in_srgb,var(--serakki-accent)_8%,var(--serakki-canvas))] px-3 py-2 font-[Avenir_Next,Avenir,Segoe_UI,sans-serif] text-xs leading-4 text-[var(--serakki-paper)]",
				className,
			)}
		>
			<div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
				<strong className="inline-flex items-center gap-1.5 text-[var(--serakki-accent)]">
					<FlaskConical className="size-4 shrink-0" /> Playtest
				</strong>
				<span>Free access. Accounts reset before Early Access.</span>
			</div>
			<a
				data-action="read playtest terms"
				href="/legal/playtest"
				target="_blank"
				rel="noreferrer"
				className="inline-flex items-center gap-1 whitespace-nowrap text-[var(--serakki-accent)] underline underline-offset-3 hover:no-underline"
			>
				Read terms <ArrowUpRight className="size-3.5" />
			</a>
		</div>
	);
}
