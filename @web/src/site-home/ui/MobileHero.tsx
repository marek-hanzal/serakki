import { EditionAction } from "~web/site-home/ui/EditionAction";
import { ArtworkImage } from "~web/site-artwork/ui/ArtworkImage";
import { readWebsiteImageSourceFn } from "~web/site-artwork/fn/readWebsiteImageSourceFn";
import { homeProductFacts } from "~web/site-home/constant/homeProductFacts";
import { MobileCats } from "~web/site-home/ui/MobileCats";
import { MobileVisitArtwork } from "~web/site-home/ui/MobileVisitArtwork";
import { useScrollArtworkController } from "~web/scroll-artwork/ui/useScrollArtworkController";
import { heroVariants } from "~web/site-home/constant/heroVariants";
import { Gift, Sparkle } from "lucide-react";

export function MobileHero() {
	const portal = useScrollArtworkController({
		initialSource: readWebsiteImageSourceFn("world-forest-portal"),
		variants: heroVariants.portal,
	});
	const camp = useScrollArtworkController({
		initialSource: readWebsiteImageSourceFn("world-base-camp"),
		variants: heroVariants.camp,
	});
	const detail = useScrollArtworkController({
		initialSource: readWebsiteImageSourceFn("world-packed-tent"),
		variants: heroVariants.detail,
	});
	return (
		<section
			className="pt-[var(--site-header-height)] px-[20px] pb-0"
			data-ui="MobileHero"
		>
			<div className="mobile-hero-scene relative isolate w-[min(100%,_520px)] mt-[10px] mb-0 aspect-square mx-auto">
				<MobileVisitArtwork
					className="drop-shadow-[0_12px_20px_color-mix(in_srgb,var(--color-workshop-glow)_14.51%,transparent)] w-[94%] h-[94%] left-[7%] top-[-3%] rotate-[-7deg]"
					hostRef={portal.hostRef}
					artwork={portal.artwork}
					loading="eager"
					fetchPriority="high"
				/>
				<MobileVisitArtwork
					className="w-[46%] h-[46%] left-[-5%] bottom-[20%] rotate-[-3deg]"
					hostRef={camp.hostRef}
					artwork={camp.artwork}
					loading="eager"
				/>
				<MobileVisitArtwork
					className="w-[24%] h-[24%] right-[1.5%] bottom-[20%]"
					hostRef={detail.hostRef}
					artwork={detail.artwork}
					loading="eager"
				/>
				<h1
					className="mobile-hero-question text-shadow-[3px_4px_0_var(--color-accent-paper)] absolute inset-0 m-0 font-display font-bold tracking-[-0.045em] text-[clamp(70px,_19vw,_110px)] leading-none pointer-events-none"
					data-nosnippet=""
				>
					<span className="absolute left-[-2%] top-[7%] rotate-[-5deg]">What…</span>
					<em className="absolute right-[-1%] bottom-[31%] isolate rotate-[-5deg] text-shadow-[2px_3px_0_var(--color-paper),0_6px_14px_color-mix(in_srgb,var(--color-media)_70.196%,transparent)]">
						…if?
					</em>
				</h1>
			</div>
			<div
				className="w-[calc(100%_+_40px)] mt-[-64px] mx-[-20px] mb-0 pt-[28px] px-[24px] pb-[24px] z-[1] shadow-scene relative isolate bg-paper text-ink rounded-[52px_0_0_18px]"
				data-ui="MobileMini"
			>
				<div className="absolute inset-0 z-[-1] overflow-hidden rounded-[inherit] pointer-events-none">
					<ArtworkImage
						src={readWebsiteImageSourceFn("world-packed-tent")}
						width="640"
						height="640"
						loading="lazy"
						alt=""
						className="absolute w-[320px] h-[320px] top-[-120px] right-[-120px] opacity-[0.15] rotate-[-14deg] blur-[8px]"
					/>
				</div>
				<h2 className="leading-[1.08] text-[clamp(34px,_9.5vw,_48px)] m-0">
					{homeProductFacts.mini.heading.lead}
					<em className="block text-accent-paper">
						{homeProductFacts.mini.heading.emphasis}
					</em>
				</h2>
				<div className="grid grid-cols-[minmax(0,_1fr)_94px] items-center gap-[12px] mt-[24px] mx-0 mb-[24px]">
					<p className="text-[15px] text-muted-paper m-0 leading-[1.65]">
						{homeProductFacts.mini.invitation}
					</p>
					<svg
						className="rotate-[8deg] w-full h-auto"
						viewBox="0 0 120 110"
					>
						<rect
							x="12"
							y="16"
							width="100"
							height="70"
							rx="9"
							fill="var(--color-accent-paper)"
							opacity="0.25"
						/>
						<rect
							x="6"
							y="9"
							width="100"
							height="70"
							rx="9"
							fill="var(--color-ink)"
						/>
						<path
							d="M46 79V96H66V79M30 100H82"
							fill="none"
							stroke="var(--color-ink)"
							strokeWidth="5"
							strokeLinecap="round"
						/>
						<path
							d="M19 22H43V46H19ZM43 46H67V70H43ZM67 22H91V46H67Z"
							fill="var(--color-accent)"
							opacity="0.22"
						/>
						<Sparkle
							x={31}
							y={22}
							width={48}
							height={48}
							fill="var(--color-portal-glow)"
							stroke="none"
						/>
						<Sparkle
							x={87}
							y={-3}
							width={34}
							height={34}
							fill="var(--color-accent-paper)"
							stroke="none"
						/>
					</svg>
				</div>
				<p className="mt-0 mb-4 flex items-center justify-center gap-2 text-[17px] font-semibold text-accent-paper">
					<Gift className="size-5 shrink-0" />
					{homeProductFacts.mini.offer}
				</p>
				<EditionAction className="w-full" />
				<p className="mt-5 mb-0 text-center text-[15px] text-muted-paper">
					{homeProductFacts.mini.steps}
				</p>
			</div>
			<MobileCats />
		</section>
	);
}
