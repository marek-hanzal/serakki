import { ArrowUpRight, FlaskConical } from "lucide-react";
import { twMerge } from "tailwind-merge";

// @PLAYTEST Remove the temporary banner and its explicit page mounts at Early Access.
/** Account and public headers opt in; Game and Studio never inherit this notice. */
export function PlaytestNotice({ className }: { readonly className?: string }) {
	return (
		<div
			data-ui="PlaytestNotice"
			className={twMerge(
				"w-full shrink-0 border-y border-[color:color-mix(in_srgb,var(--serakki-accent)_75%,transparent)] bg-[color:color-mix(in_srgb,var(--serakki-accent)_30%,var(--serakki-canvas))] font-[Avenir_Next,Avenir,Segoe_UI,sans-serif] text-[13px] leading-5 text-[var(--serakki-paper)]",
				className,
			)}
		>
			<div className="mx-auto grid h-full min-h-12.5 w-[min(100%_-_40px,1120px)] grid-cols-[minmax(0,1fr)_auto] items-center gap-3 py-3">
				<div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
					<strong className="inline-flex items-center gap-2 text-base font-extrabold tracking-[0.04em] text-[var(--serakki-accent)] text-shadow-[1.5px_1.5px_0_var(--serakki-canvas)]">
						<FlaskConical className="size-5 shrink-0" /> Playtest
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
		</div>
	);
}
