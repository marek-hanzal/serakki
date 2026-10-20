import { websiteDiscoverySlots } from "~/site-playground/constant/websiteDiscoverySlots";
import { ItemArtwork } from "~/ui/ui/ItemArtwork";
import { readWebsiteResourceUrlFn } from "~/site-playground/fn/readWebsiteResourceUrlFn";
import { websitePlayground } from "~/site-playground/config/websitePlayground";
import { readWebsiteBindingIssueFn } from "~/site-playground/fn/readWebsiteBindingIssueFn";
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
				{websiteDiscoverySlots.map((name, slot) => {
					const item = websitePlayground.discoveries[name];
					const issue = readWebsiteBindingIssueFn(websitePlayground, {
						kind: "discovery",
						slot: name,
					});
					return (
						<article
							className="world-discovery relative text-center"
							data-ui-tone={tones[slot % tones.length]}
							key={name}
						>
							{slot < websiteDiscoverySlots.length - 1 && (
								<ArrowRight className="absolute top-[66px] right-[-26px] w-[26px] h-[26px] text-accent/55" />
							)}
							{item === undefined ? (
								<p data-ui="WebsiteBindingIssue">
									<span data-nosnippet="">{issue}</span>
								</p>
							) : (
								<>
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
													item.artwork.default[0],
												)}
												compositeUrl={
													item.artwork.default[1] === undefined
														? undefined
														: readWebsiteResourceUrlFn(
																item.artwork.default[1],
															)
												}
											/>
										</div>
									</div>
									<h3 className="font-display font-semibold text-[20px] tracking-[-0.04em]">
										{item.description}
									</h3>
								</>
							)}
						</article>
					);
				})}
			</div>
		</section>
	);
}
