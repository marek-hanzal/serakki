import { websiteDiscoverySlots } from "~/site-playground/fn/readWebsiteDiscoveryFn";
import { ItemArtwork } from "~/ui/ui/ItemArtwork";
import {
	readWebsiteResourceUrlFn,
	websitePlayground,
} from "~/site-playground/config/websitePlayground";
import { readWebsiteBindingIssueFn } from "~/site-playground/fn/readWebsiteBindingIssueFn";
import { useLayoutEffect, useRef } from "react";
import { ArrowRight } from "lucide-react";

const tones = [
	"meadow",
	"crystal",
	"rose",
	"gold",
] as const;

/** Center once on admission; native scrolling owns every subsequent choice. */
export function WorldDiscoveries() {
	const trackRef = useRef<HTMLDivElement>(null);
	useLayoutEffect(() => {
		const track = trackRef.current;
		if (track !== null) track.scrollLeft = (track.scrollWidth - track.clientWidth) / 2;
	}, []);
	return (
		<section
			className="relative z-[1] pt-[35px] px-0 pb-[40px]"
			data-ui="WorldDiscoveries"
			id="worlds"
		>
			<div
				className="flex gap-[28px] overflow-x-auto [scrollbar-color:var(--color-accent-soft)_transparent] pt-[30px] px-[24px] pb-[25px]"
				ref={trackRef}
			>
				{websiteDiscoverySlots.map((name, slot) => {
					const item = websitePlayground.discoveries[name];
					const issue = readWebsiteBindingIssueFn(websitePlayground, {
						kind: "discovery",
						slot: name,
					});
					return (
						<article
							className="world-discovery relative flex-[0_0_300px] text-center first:ml-auto last:mr-auto"
							data-ui-tone={tones[slot % tones.length]}
							key={name}
						>
							{slot < websiteDiscoverySlots.length - 1 && (
								<ArrowRight className="absolute top-[100px] right-[-26px] w-[26px] h-[26px] text-accent/55" />
							)}
							{item === undefined ? (
								<p data-ui="WebsiteBindingIssue">
									<span data-nosnippet="">{issue}</span>
								</p>
							) : (
								<>
									<div className="world-discovery-art relative isolate h-[210px] mt-0 mx-0 mb-[18px]">
										<div
											className="w-[210px] h-[210px] my-0 mx-auto"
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
									<h3 className="font-display font-semibold text-[24px] tracking-[-0.04em]">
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
