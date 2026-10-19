import { ArrowRight } from "lucide-react";
import { ArtworkCard } from "~/ui/ui/ArtworkCard";
import { PrimaryButton } from "~/ui/ui/Button";
import { MyMiniLayout } from "./MyMiniLayout";

/** Visual Mini collection sketch; no pack inventory or playable session is acquired yet. */
export function MyMiniSerapacks() {
	return (
		<MyMiniLayout>
			<div
				className="w-full"
				data-ui="MyMiniSerapacks"
			>
				<header className="mb-10">
					<p className="mb-3 text-xs font-semibold uppercase tracking-[0.2em] text-accent">
						Serakki Mini
					</p>
					<h1 className="text-5xl font-bold tracking-tight">Your Serapacks.</h1>
				</header>
				<div className="w-80">
					<ArtworkCard
						label="Serakki Mini"
						description="A compact, self-contained adventure built on Serakki."
						artwork={
							<div className="relative isolate grid aspect-square w-full place-items-center">
								<div className="pointer-events-none absolute inset-8 -z-1 rounded-full bg-accent/10 blur-2xl" />
								<span className="-rotate-6 text-7xl font-bold italic tracking-[-0.07em] text-accent">
									Mini.
								</span>
							</div>
						}
						details={
							<PrimaryButton
								className="shrink-0 gap-2"
								data-action="play mini"
							>
								Play <ArrowRight className="size-4" />
							</PrimaryButton>
						}
					/>
				</div>
			</div>
		</MyMiniLayout>
	);
}
