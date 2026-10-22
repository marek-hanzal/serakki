import { homeProductFacts } from "~/site-home/constant/homeProductFacts";
import { HeroInvitation } from "~/site-home/ui/HeroInvitation";
import { HeroWorld } from "~/site-home/ui/HeroWorld";
import { HeroCats } from "./HeroCats";
import { RegistrationAction } from "./RegistrationAction";
import { RegistrationAvailability } from "~/registration/ui/RegistrationAvailability";
import { Link } from "@tanstack/react-router";
import { ArtworkImage } from "~/site-artwork/ui/ArtworkImage";
import { readWebsiteImageSourceFn } from "~/site-playground/fn/readWebsiteImageSourceFn";
import { Gift } from "lucide-react";

export function DesktopHero() {
	return (
		<section
			data-ui="DesktopHero"
			className="relative m-auto w-[1200px] pt-[66px] pb-[75px]"
		>
			<div className="relative h-[548px] isolate z-[1]">
				<div className="hero-atmosphere absolute z-[-1] inset-[0_-220px_auto] h-[1000px] pointer-events-none" />
				<HeroWorld />
				<div className="absolute inset-0 z-[2]">
					<HeroInvitation />
				</div>
			</div>
			<div
				className="shadow-scene relative isolate w-[1120px] p-[32px] z-[2] bg-paper text-ink rounded-[32px_88px_32px_32px] m-auto"
				id="mini"
				data-ui="HeroRegistration"
			>
				<div className="hero-invitation-atmosphere absolute inset-0 z-[-1] rounded-[inherit] overflow-hidden pointer-events-none">
					<ArtworkImage
						className="hero-invitation-art blur-[7px] absolute w-[440px] h-[440px] left-[-85px] top-[-140px] rotate-[-14deg] opacity-[0.18]"
						src={readWebsiteImageSourceFn("world-packed-tent")}
						width="640"
						height="640"
						loading="lazy"
						alt=""
					/>
				</div>
				<div className="grid grid-cols-[minmax(0,1fr)_360px] items-center gap-12">
					<div>
						<h2 className="text-[48px] leading-[1.05] m-0">
							{homeProductFacts.account.heading.lead}
							<br />
							<em className="text-accent-paper">
								{homeProductFacts.account.heading.emphasis}
							</em>
						</h2>
						<p className="text-[18px] leading-[1.6] text-muted-paper mt-5 mb-0 max-w-[580px]">
							{homeProductFacts.account.invitation}
						</p>
					</div>
					<div className="pt-3">
						<p className="mt-0 mb-4 flex items-center justify-center gap-2 text-[18px] font-semibold text-accent-paper">
							<Gift className="size-5 shrink-0" />
							{homeProductFacts.account.offer}
						</p>
						<RegistrationAction className="w-full" />
						<RegistrationAvailability className="mt-4 text-center text-muted-paper" />
						<p className="mt-5 mb-0 text-center text-[16px] text-muted-paper">
							{homeProductFacts.account.steps}
						</p>
						<p className="mt-6 mb-0 text-center text-[13px] text-muted-paper">
							Already registered?{" "}
							<Link
								className="underline underline-offset-4 hover:text-accent-paper"
								to="/login"
								search={{
									return: homeProductFacts.account.destination,
								}}
							>
								Sign in
							</Link>
						</p>
					</div>
				</div>
			</div>
			<div className="relative z-[3] h-[112px] mt-[48px] mx-0 mb-[-48px]">
				<HeroCats />
				<h2 className="text-shadow-[3px_4px_0_var(--color-paper)] relative z-[1] text-[112px] leading-none m-0 text-center text-accent rotate-[-4deg]">
					<em>
						<span data-nosnippet="">…why?</span>
					</em>
				</h2>
			</div>
		</section>
	);
}
