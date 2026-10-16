import { homeProductFacts } from "~/site-home/config/homeProductFacts";
import { HeroInvitation } from "~/site-home/ui/HeroInvitation";
import { HeroWorld } from "~/site-home/ui/HeroWorld";
import { DownloadChoices } from "~/site-download/ui/DownloadChoices";
import { DownloadWorld } from "~/site-download/ui/DownloadWorld";
import { ArtworkImage } from "~/site-artwork/ui/ArtworkImage";
import { readWebsiteImageSourceFn } from "~/site-playground/config/websitePlayground";

export function DesktopHero() {
	return (
		<section
			data-ui="DesktopHero"
			className="relative w-[1200px] pb-[100px] m-auto"
		>
			<div className="relative h-[548px] isolate z-[1]">
				<div className="hero-atmosphere absolute z-[-1] inset-[0_-220px_auto] h-[1000px] pointer-events-none" />
				<HeroWorld />
				<div className="absolute inset-0 z-[2]">
					<HeroInvitation />
				</div>
			</div>
			<div
				className="shadow-scene relative isolate w-[1120px] pt-[24px] px-[28px] pb-[20px] z-[2] bg-paper text-ink rounded-[32px_88px_32px_32px] m-auto"
				id="mini"
				data-ui="HeroDownloads"
			>
				<div className="hero-download-atmosphere absolute inset-0 z-[-1] rounded-[inherit] overflow-hidden pointer-events-none">
					<ArtworkImage
						className="hero-download-art blur-[7px] absolute w-[440px] h-[440px] left-[-85px] top-[-140px] rotate-[-14deg] opacity-[0.18]"
						src={readWebsiteImageSourceFn("world-packed-tent")}
						width="640"
						height="640"
						loading="lazy"
						alt=""
					/>
				</div>
				<div
					className="flex items-center justify-between mb-[24px] scroll-mt-[32px]"
					id="download"
				>
					<h2 className="text-[38px] m-0">
						Download <em className="text-accent-paper">Serakki Mini</em>
					</h2>
					<span className="inline-flex items-center gap-[8px] py-[6px] px-[14px] border border-border-accent rounded-[6px_16px_6px_14px] bg-paper text-accent-paper text-[14px] font-[650] rotate-[-3deg]">
						<span className="text-[22px]">✦</span> Free to play
					</span>
				</div>
				<DownloadChoices />
				<p className="text-[12px] text-muted-paper mt-[18px] mx-0 mb-0 pt-[12px] border-t border-t-border-paper">
					{homeProductFacts.miniBoundary}
				</p>
			</div>
			<div className="relative z-[3] h-[112px] mt-[48px] mx-0 mb-[-48px]">
				<DownloadWorld />
				<h2 className="text-shadow-[3px_4px_0_var(--color-paper)] relative z-[1] text-[112px] leading-none m-0 text-center text-accent rotate-[-4deg]">
					<em>
						<span data-nosnippet="">…why?</span>
					</em>
				</h2>
			</div>
		</section>
	);
}
