import { ArtworkImage } from "~/site-artwork/ui/ArtworkImage";
import { BoardDemo } from "~/board-demo/ui/BoardDemo";
import { readWebsiteImageSourceFn } from "~/site-playground/fn/readWebsiteImageSourceFn";
import { readWebsiteResourceUrlFn } from "~/site-playground/fn/readWebsiteResourceUrlFn";
import { ScrollArtwork } from "~/scroll-artwork/ui/ScrollArtwork";
import { buildingVariants } from "~/site-home/constant/buildingVariants";
import { companionVariants } from "~/site-home/constant/companionVariants";
import { cropVariants } from "~/site-home/constant/cropVariants";
import { SceneEdges } from "~/site-home/ui/SceneEdges";
import { HomeStory } from "~/site-home/ui/HomeStory";
import { useRef } from "react";
import { homeProductFacts } from "~/site-home/constant/homeProductFacts";
import { Sparkle } from "lucide-react";

export function PlayInvitation() {
	const cropSeenRef = useRef<HTMLDivElement>(null);
	return (
		<section
			className="home-curiosity w-[calc(100%_-_var(--scene-inset))] isolate relative py-[60px] px-0 ml-[var(--scene-inset)] text-ink rounded-[88px_0_0_24px] [--edge-left-top:430px] [--edge-right-top:220px]"
			id="game"
			data-ui="PlayInvitation"
		>
			<SceneEdges
				rightIllustration={
					<ScrollArtwork
						className="relative object-contain w-full h-full"
						initialSource={readWebsiteImageSourceFn("world-house")}
						variants={buildingVariants}
						repeatRandomly
					/>
				}
				leftIllustration={
					<ScrollArtwork
						className="relative object-contain w-full h-full"
						initialSource={readWebsiteImageSourceFn("world-corn")}
						variants={cropVariants}
						repeatRandomly
						seenRef={cropSeenRef}
					/>
				}
			/>
			<div
				className="absolute left-[calc(-1_*_var(--scene-inset))] top-[var(--edge-left-top)] w-[var(--scene-inset)] h-[var(--scene-edge-size)] pointer-events-none"
				ref={cropSeenRef}
			/>
			<div className="relative z-[1] w-[1120px] mt-0 mb-[36px] flex justify-between items-center mx-auto">
				<div className="[&_h2]:m-0 [&_h2]:ml-[12px] [&_em]:text-accent-paper">
					<HomeStory story="curiosity" />
				</div>
				<p className="mt-0 mr-[42px] mb-0 ml-0 text-muted-paper text-[18px] rotate-[-4deg]">
					Pick something up.
					<br />
					See what reacts.
				</p>
			</div>
			<p className="relative z-[1] w-[1120px] mx-auto mb-[38px] text-[19px] leading-[1.6] text-muted-paper">
				{homeProductFacts.identity} {homeProductFacts.personality} Go on. See what happens.
			</p>
			<div className="curiosity-playground relative z-[1] isolate w-[1120px] h-[700px] m-auto">
				<svg
					className="absolute inset-0 overflow-visible pointer-events-none [stroke-width:2] [stroke-linecap:round] [stroke-linejoin:round] w-full h-full"
					viewBox="0 0 1120 700"
					fill="none"
				>
					<g className="stroke-accent-paper opacity-[0.6]">
						<Sparkle
							className="text-accent-paper"
							x={0}
							y={4}
							width={46}
							height={46}
							strokeWidth={1}
						/>
						<path d="M522 -64L533 -49M552 -76L551 -55M576 -63L564 -49" />
						<Sparkle
							className="text-accent-paper"
							x={574}
							y={320}
							width={36}
							height={36}
							strokeWidth={1.3}
						/>
						<path d="M567 368L562 379M611 366L620 374" />
						<circle
							cx="557"
							cy="340"
							r="3"
						/>
						<circle
							cx="625"
							cy="320"
							r="2"
						/>
						<path d="M74 548C64 568 71 584 95 585M85 573L95 585L79 592" />
					</g>
					<g className="stroke-muted-paper opacity-[0.4]">
						{[
							"translate(897 76) rotate(-24)",
							"translate(979 134) rotate(18)",
						].map((transform) => (
							<g
								key={transform}
								transform={transform}
							>
								<path d="M6 15C9 9 16 9 19 15L23 22C25 29 18 31 13 27C7 31 0 29 2 23Z" />
								<ellipse
									cx="1"
									cy="12"
									rx="3"
									ry="4"
								/>
								<ellipse
									cx="8"
									cy="4"
									rx="3"
									ry="4"
								/>
								<ellipse
									cx="18"
									cy="4"
									rx="3"
									ry="4"
								/>
								<ellipse
									cx="25"
									cy="12"
									rx="3"
									ry="4"
								/>
							</g>
						))}
					</g>
				</svg>
				<div className="curiosity-camp absolute z-[3] left-[130px] top-[530px] w-[280px] h-[135px] pointer-events-none">
					<ArtworkImage
						className="left-0 bottom-[5px] w-[114px] h-[114px] rotate-[-12deg] absolute object-contain drop-shadow-[0_12px_8px_color-mix(in_srgb,var(--color-ink)_12.549%,transparent)]"
						src={readWebsiteResourceUrlFn("firewood")}
						width="512"
						height="512"
						loading="lazy"
						alt=""
					/>
					<ArtworkImage
						className="left-[100px] bottom-[-4px] w-[168px] h-[168px] absolute object-contain drop-shadow-[0_12px_8px_color-mix(in_srgb,var(--color-ink)_12.549%,transparent)]"
						src={readWebsiteResourceUrlFn("burning-campfire")}
						width="512"
						height="512"
						loading="lazy"
						alt=""
					/>
					<ArtworkImage
						className="right-[-15px] bottom-[28px] w-[87px] h-[87px] rotate-[9deg] absolute object-contain drop-shadow-[0_12px_8px_color-mix(in_srgb,var(--color-ink)_12.549%,transparent)]"
						src={readWebsiteImageSourceFn("world-lantern")}
						width="640"
						height="640"
						loading="lazy"
						alt=""
					/>
				</div>
				<div className="absolute z-[2] left-[40px] top-[40px] w-[488px] rotate-[-2deg]">
					<div
						className="curiosity-board-label flex gap-[14px] items-center text-[20px] mt-0 mx-0 mb-[16px]"
						data-nosnippet=""
					>
						<span className="grid place-items-center w-[27px] h-[27px] border border-border-accent rounded-[50%] text-[11px] text-accent-paper bg-paper shadow-[3px_3px_0_var(--color-accent-soft)]">
							01
						</span>{" "}
						A log. An axe. A spark.
					</div>
					<p className="mt-[-6px] mb-4 text-[17px] leading-[1.45] text-muted-paper">
						Split the log. Build the fire. Add a spark.
					</p>
					<BoardDemo
						frameClassName="aspect-[4/3] rounded-[14px] border-8 border-media shadow-[0_15px_24px_color-mix(in_srgb,var(--color-ink)_12.549%,transparent)]"
						demo="home-01"
					/>
				</div>
				<div className="curiosity-friends absolute z-[3] w-[var(--companion-size)] h-[var(--companion-size)] left-[584px] top-[-14px] pointer-events-none">
					<ScrollArtwork
						className="curiosity-companions drop-shadow-[0_16px_12px_color-mix(in_srgb,var(--color-ink)_12.549%,transparent)] absolute inset-[0_auto_auto_0] w-[calc(var(--companion-size)_*_1.4)] h-[calc(var(--companion-size)_*_1.1)]"
						initialSource={readWebsiteImageSourceFn("world-puppy-with-fawn")}
						variants={companionVariants}
					/>
				</div>
				<div className="absolute z-[2] right-[32px] top-[216px] w-[432px] rotate-[2deg]">
					<div
						className="curiosity-board-label flex gap-[14px] items-center text-[20px] mt-0 mx-0 mb-[16px]"
						data-nosnippet=""
					>
						<span className="grid place-items-center w-[27px] h-[27px] border border-border-accent rounded-[50%] text-[11px] text-accent-paper bg-paper shadow-[3px_3px_0_var(--color-accent-soft)]">
							02
						</span>{" "}
						A pillow with a secret.
					</div>
					<p className="mt-[-6px] mb-4 text-[17px] leading-[1.45] text-muted-paper">
						Hide the coins. Stitch the pillow. Introduce the puppy.
					</p>
					<BoardDemo
						frameClassName="aspect-[4/3] rounded-[14px] border-8 border-media shadow-[0_15px_24px_color-mix(in_srgb,var(--color-ink)_12.549%,transparent)]"
						demo="home-02"
					/>
				</div>
			</div>
		</section>
	);
}
