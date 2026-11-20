import { ArtworkImage } from "~web/site-artwork/ui/ArtworkImage";
import { readWebsiteImageSourceFn } from "~web/site-artwork/fn/readWebsiteImageSourceFn";
import { homeProductFacts } from "~web/site-home/constant/homeProductFacts";
import { MobileVisitArtwork } from "~web/site-home/ui/MobileVisitArtwork";
import { useScrollArtworkController } from "~web/scroll-artwork/ui/useScrollArtworkController";
import { companionVariants } from "~web/site-home/constant/companionVariants";

export function MobileCuriosity() {
	const companions = useScrollArtworkController({
		initialSource: readWebsiteImageSourceFn("world-puppy-with-fawn"),
		variants: companionVariants,
	});
	return (
		<section
			className="m-0 pt-[32px] px-[24px] pb-[28px] rounded-[0_52px_18px_0] shadow-scene relative isolate bg-paper text-ink"
			id="mobile-game"
			data-ui="MobileCuriosity"
		>
			<h2 className="leading-[1.08] text-balance relative z-[1] text-[clamp(34px,9.5vw,48px)]">
				<span data-nosnippet="">
					Follow a hunch.<em className="block text-accent-paper">Make a mess.</em>
				</span>
			</h2>
			<p className="text-[16px] text-muted-paper my-[20px] mx-0 leading-[1.6]">
				<span data-nosnippet="">{homeProductFacts.identity}</span>
			</p>
			<div className="mobile-curiosity-scene relative w-[min(100%,_300px)] mt-[20px] mb-0 isolate aspect-square mx-auto">
				<ArtworkImage
					className="w-[30%] h-[30%] left-[-7%] top-0 rotate-[-16deg] absolute object-contain drop-shadow-[0_10px_12px_color-mix(in_srgb,var(--color-ink)_12.549%,transparent)]"
					src={readWebsiteImageSourceFn("Flint And Steel")}
					width="512"
					height="512"
					loading="lazy"
					alt=""
				/>
				<MobileVisitArtwork
					className="mobile-companions w-[78%] h-[78%] top-[-7%] right-[-2%]"
					hostRef={companions.hostRef}
					artwork={companions.artwork}
				/>
				<ArtworkImage
					className="w-[32%] h-[32%] bottom-[2%] left-[-4%] rotate-[-8deg] absolute object-contain drop-shadow-[0_10px_12px_color-mix(in_srgb,var(--color-ink)_12.549%,transparent)]"
					src={readWebsiteImageSourceFn("Firewood")}
					width="512"
					height="512"
					loading="lazy"
					alt=""
				/>
				<ArtworkImage
					className="w-[45%] h-[45%] bottom-[-2%] left-[26%] absolute object-contain drop-shadow-[0_10px_12px_color-mix(in_srgb,var(--color-ink)_12.549%,transparent)]"
					src={readWebsiteImageSourceFn("Burning Campfire")}
					width="512"
					height="512"
					loading="lazy"
					alt=""
				/>
			</div>
		</section>
	);
}
