import { Play } from "lucide-react";
import { ArtworkCardLink } from "~/ui/ui/ArtworkCardLink";

export function MyMiniGameCard() {
	return (
		<ArtworkCardLink
			data-action="play mini"
			to="/my/game/$packageId/board"
			params={{
				packageId: "serakki-mini",
			}}
			search={{}}
			preload={false}
			className="hover:border-accent"
			label="Serakki Mini"
			description="Your next discovery is waiting."
			artwork={
				<span className="relative isolate flex h-48 w-full flex-col items-center justify-center gap-6">
					<span className="pointer-events-none absolute inset-8 -z-1 rounded-full bg-accent/10 blur-2xl" />
					<span className="-rotate-6 text-7xl font-bold italic tracking-[-0.07em] text-accent">
						Mini.
					</span>
					<Play className="size-7 fill-current text-accent" />
				</span>
			}
		/>
	);
}
