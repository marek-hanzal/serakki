import {
	readWebsiteDiscoveryFn,
	websiteDiscoverySlots,
} from "../../playground/fn/readWebsiteDiscoveryFn";
import { ItemArtwork } from "~/ui/ui/ItemArtwork";
import {
	readWebsiteResourceUrlFn,
	websitePlayground,
} from "../../playground/config/websitePlayground";
import { readWebsiteBindingIssueFn } from "../../playground/fn/readWebsiteBindingIssueFn";
import { useLayoutEffect, useRef } from "react";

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
			className="home-worlds"
			data-ui="WorldDiscoveries"
			id="worlds"
		>
			<div
				className="world-discovery-track"
				ref={trackRef}
			>
				{websiteDiscoverySlots.map((name, slot) => {
					const item = readWebsiteDiscoveryFn(websitePlayground.config, name);
					const issue = readWebsiteBindingIssueFn(websitePlayground, {
						kind: "discovery",
						slot: name,
					});
					return (
						<article
							className="world-discovery"
							data-ui-tone={tones[slot % tones.length]}
							key={name}
						>
							{item === undefined ? (
								<p data-ui="WebsiteBindingIssue">
									<span data-nosnippet="">{issue}</span>
								</p>
							) : (
								<>
									<div className="world-discovery-art">
										<div
											className="world-discovery-composition"
											style={{
												scale: item.artwork.scale,
											}}
										>
											<ItemArtwork
												className="size-full"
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
									<h3>{item.description}</h3>
								</>
							)}
						</article>
					);
				})}
			</div>
		</section>
	);
}
