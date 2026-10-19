import { ArrowRight, Sparkles } from "lucide-react";
import { PrimaryButton } from "~/ui/ui/Button";
import { MyMiniLayout } from "./MyMiniLayout";

/** Claim presentation only; the purchase command will be connected in a later slice. */
export function MyMiniClaim() {
	return (
		<MyMiniLayout>
			<div
				className="grid w-full grid-cols-[1fr_20rem] items-center gap-20"
				data-ui="MyMiniClaim"
			>
				<section>
					<p className="mb-4 text-xs font-semibold uppercase tracking-[0.2em] text-accent">
						A world of its own
					</p>
					<h1 className="max-w-120 text-6xl leading-tight font-bold tracking-tight">
						An adventure.
						<br />
						All yours.
					</h1>
					<p className="mt-6 max-w-100 text-lg leading-relaxed text-muted">
						A compact, self-contained adventure game built on the foundations of
						Serakki. Claim Mini and make this world your own.
					</p>
					<PrimaryButton
						className="mt-8 h-14 w-60 justify-between px-6 text-lg"
						data-action="claim mini"
					>
						Claim Mini <ArrowRight className="size-5" />
					</PrimaryButton>
					<p className="mt-5 text-sm text-subtle">This one is on me</p>
				</section>
				<div className="relative isolate flex h-80 flex-col items-center justify-center">
					<div className="pointer-events-none absolute inset-0 -z-1 rounded-full bg-accent/10 blur-3xl" />
					<Sparkles
						className="absolute top-3 right-5 size-7 text-accent"
						strokeWidth={1.5}
					/>
					<p className="text-2xl font-bold tracking-[-0.06em]">Serakki</p>
					<p className="-rotate-6 text-[120px] leading-none font-bold italic tracking-[-0.07em] text-accent">
						Mini.
					</p>
					<span className="absolute bottom-8 left-5 text-3xl text-accent/60">✧</span>
				</div>
			</div>
		</MyMiniLayout>
	);
}
