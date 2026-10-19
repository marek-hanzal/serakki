import { ArrowRight, Play } from "lucide-react";
import { readWebsiteImageSourceFn } from "~/site-playground/config/websitePlayground";
import { ArtworkCardLink } from "~/ui/ui/ArtworkCardLink";
import { MyGameLayout } from "./MyGameLayout";

/** A handwritten collection sketch; Game keeps its exact runtime and content admission. */
export function MySerakkiSerapacks() {
	return (
		<MyGameLayout
			edition="serakki"
			contentClassName="block py-12"
		>
			<section
				className="w-full"
				data-ui="MySerakkiSerapacks"
			>
				<h1 className="mb-8 text-5xl font-bold tracking-tight">
					Make yourself{" "}
					<span className="inline-block -rotate-2 rounded-2xl bg-accent/10 px-3 py-1 italic text-accent">
						at home.
					</span>
				</h1>
				<div className="grid grid-cols-3 gap-5">
					<ArtworkCardLink
						data-action="play serakki"
						to="/my/game/$packageId/board"
						params={{
							packageId: "serakki",
						}}
						search={{}}
						preload={false}
						className="hover:border-accent"
						label="Serakki"
						description="Build an economy of your own."
						artwork={
							<span className="relative isolate grid h-48 w-full place-items-center">
								<img
									src={readWebsiteImageSourceFn("world-industrial-portal")}
									alt=""
									draggable={false}
									className="size-48 object-contain drop-shadow-artwork"
								/>
								<Play className="absolute bottom-0 size-7 fill-current text-accent" />
							</span>
						}
					/>
					<ArtworkCardLink
						data-action="browse serapacks"
						to="/my/serapacks"
						preload={false}
						className="hover:border-accent"
						label="Find your next world"
						description="Browse the Serapack catalog."
						artwork={
							<img
								src={readWebsiteImageSourceFn("world-homeland-portal")}
								alt=""
								draggable={false}
								className="size-48 object-contain drop-shadow-artwork"
							/>
						}
						details={<ArrowRight className="mb-1 size-5 shrink-0 text-accent" />}
					/>
				</div>
			</section>
		</MyGameLayout>
	);
}
