import { ItemArtwork } from "~/ui/ui/ItemArtwork";
import { readWebsiteResourceUrlFn } from "~web/site-playground/fn/readWebsiteResourceUrlFn";
import { websitePlayground } from "~web/site-playground/config/websitePlayground";
import { ArrowRight } from "lucide-react";

const tones = [
	"meadow",
	"crystal",
	"rose",
	"gold",
] as const;

/** A compact authored example sits beside the economy story, not in a separate sales section. */
export function WorldDiscoveries() {
	return (
		<section
			className="relative z-[1] py-[20px]"
			data-ui="WorldDiscoveries"
			id="worlds"
		>
			<div className="grid grid-cols-4 gap-[28px]">
				{websitePlayground.discoveries.map((item, slot) => {
					return (
						<article
							className="world-discovery relative text-center"
							data-ui-tone={tones[slot % tones.length]}
							key={item.uid}
						>
							{slot < websitePlayground.discoveries.length - 1 && (
								<ArrowRight className="absolute top-[66px] right-[-26px] w-[26px] h-[26px] text-accent/55" />
							)}
							<div className="world-discovery-art relative isolate h-[140px] mt-0 mx-0 mb-[10px]">
								<div
									className="w-[140px] h-[140px] my-0 mx-auto"
									style={{
										scale: item.artwork.scale,
									}}
								>
									<ItemArtwork
										className=" size-full"
										loading="lazy"
										sourceUrl={readWebsiteResourceUrlFn(
											item.artwork.artworkUid,
										)}
									/>
								</div>
							</div>
							<h3 className="font-display font-semibold text-[20px] tracking-[-0.04em]">
								{item.description}
							</h3>
						</article>
					);
				})}
			</div>
		</section>
	);
}
