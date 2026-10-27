import { Scrollable } from "~/ui/ui/Scrollable";
import { MoveHorizontal, Sparkle } from "lucide-react";

/** The width notice covers every retained product surface, including portalled controls. */
export function MyViewportNotice() {
	return (
		<section
			className="fixed inset-0 z-[1000] overflow-hidden bg-[var(--ak-studio-background)] font-[Avenir_Next,Avenir,Segoe_UI,sans-serif] text-foreground"
			data-ui="MyViewportNotice"
		>
			<Scrollable className="grid size-full place-items-center px-6 py-10">
				<div className="my-auto grid w-full max-w-112 justify-items-center text-center">
					<p className="mb-12 text-xl font-bold tracking-[-0.055em]">
						Serakki<span className="text-accent">.</span>
					</p>
					<div className="relative mb-8 grid h-28 w-40 place-items-center rounded-[28px_10px_28px_10px] border-2 border-accent/40 bg-accent/5">
						<div className="absolute inset-x-0 top-0 flex h-7 items-center gap-1.5 border-b border-accent/20 px-3">
							<span className="size-1.5 rounded-full bg-accent" />
							<span className="size-1.5 rounded-full bg-accent/50" />
							<span className="size-1.5 rounded-full bg-accent/25" />
						</div>
						<MoveHorizontal
							className="mt-6 size-16 text-accent drop-shadow-artwork"
							strokeWidth={1.5}
						/>
						<Sparkle className="absolute -right-5 -top-4 size-7 rotate-12 text-accent" />
						<Sparkle className="absolute -bottom-2 -left-4 size-4 -rotate-12 text-muted" />
					</div>
					<h1 className="text-[clamp(32px,7vw,48px)] leading-tight font-bold tracking-tight">
						Give your world
						<br />
						<span className="italic text-accent">some room.</span>
					</h1>
					<p className="mt-5 max-w-88 text-base leading-relaxed text-muted">
						Widen this window to continue. Your game and work are staying right here.
					</p>
				</div>
			</Scrollable>
		</section>
	);
}
