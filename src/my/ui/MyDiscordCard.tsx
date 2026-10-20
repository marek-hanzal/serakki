import { ArrowUpRight, MessagesSquare } from "lucide-react";
import { serakkiIdentity } from "~/serakki-brand/constant/serakkiIdentity";
import { ArtworkCardLink } from "~/ui/ui/ArtworkCardLink";

export function MyDiscordCard() {
	return (
		<ArtworkCardLink
			data-action="join serakki discord"
			to={serakkiIdentity.discord}
			target="_blank"
			rel="noopener noreferrer"
			preload={false}
			className="hover:border-accent"
			label="Discord"
			description="Ideas, questions and discoveries."
			artwork={
				<span className="relative isolate grid h-48 w-full place-items-center text-muted group-hover:text-accent">
					<span className="pointer-events-none absolute inset-8 -z-1 rounded-full bg-accent/8 blur-2xl" />
					<MessagesSquare
						className="size-20"
						strokeWidth={1.25}
					/>
				</span>
			}
			details={<ArrowUpRight className="mb-1 size-5 shrink-0 text-accent" />}
		/>
	);
}
