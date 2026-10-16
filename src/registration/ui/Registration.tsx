import { SiteHeader } from "~/site-shell/ui/SiteHeader";
import { Link } from "@tanstack/react-router";
import { companion, kit, lantern, portal } from "virtual:registration-artwork";
import type { ReactNode } from "react";
import { ArtworkImage } from "~/site-artwork/ui/ArtworkImage";

/** This public document uses finite registration requests without mounting the launcher or product runtime. */
export function Registration({ form }: { readonly form: ReactNode }) {
	return (
		<div
			data-ui="Registration"
			className="min-h-svh overflow-clip pt-(--site-header-height) font-body text-base leading-[1.6] text-paper"
		>
			<SiteHeader />
			<main>
				<section
					className="mx-auto grid min-h-[calc(100svh_-_var(--site-header-height)_-_68px)] w-280 grid-cols-[605px_450px] items-center gap-[65px] pt-[15px] pb-[65px] max-[1280px]:block max-[1280px]:min-h-0 max-[1280px]:w-[min(100%,620px)] max-[1280px]:pt-0 max-[1280px]:pb-[38px]"
					data-ui="RegistrationLayout"
				>
					<div
						data-ui="RegistrationWorld"
						className="relative isolate h-[650px] max-[1280px]:h-auto max-[1280px]:px-6 max-[1280px]:pt-4.5 max-[1280px]:text-center"
					>
						<h1 className="relative z-2 m-0 rotate-[-4deg] pt-[46px] pl-6 font-display text-[87px] leading-[1.02] font-[750] tracking-[-0.055em] text-shadow-[2px_3px_0_var(--color-accent-paper)] max-[1280px]:z-1 max-[1280px]:mt-[11px] max-[1280px]:rotate-[-3deg] max-[1280px]:p-0 max-[1280px]:text-[clamp(44px,10.8vw,64px)] max-[1280px]:leading-[0.98] max-[1280px]:text-shadow-none">
							Your next
							<br className="max-[1280px]:hidden" />
							<em className="ml-[122px] inline-block text-[104px] text-accent not-italic text-shadow-[2px_3px_0_var(--color-ink)] max-[1280px]:ml-[55px] max-[1280px]:block max-[1280px]:[font-size:inherit] max-[1280px]:text-shadow-none">
								what if?
							</em>
						</h1>
						<div
							data-ui="RegistrationScene"
							className="absolute top-17 left-10 h-[550px] w-145 max-[1280px]:relative max-[1280px]:top-auto max-[1280px]:left-auto max-[1280px]:mx-auto max-[1280px]:-mt-2.5 max-[1280px]:h-37.5 max-[1280px]:w-70"
						>
							<ArtworkImage
								className="pointer-events-none absolute top-[5px] left-[35px] size-130 rotate-[-7deg] object-contain drop-shadow-[0_25px_35px_var(--color-media)] max-[1280px]:-top-5 max-[1280px]:left-[11px] max-[1280px]:size-50 max-[1280px]:rotate-[-6deg] max-[1280px]:drop-shadow-none"
								src={portal}
								width="1254"
								height="1254"
								decoding="async"
								alt=""
							/>
							<ArtworkImage
								className="pointer-events-none absolute bottom-0 left-1 size-[155px] rotate-[-9deg] object-contain drop-shadow-[0_15px_20px_var(--color-media)] max-[1280px]:hidden"
								src={kit}
								width="1254"
								height="1254"
								decoding="async"
								alt=""
							/>
							<ArtworkImage
								className="pointer-events-none absolute -right-[17px] -bottom-1.5 size-[215px] rotate-5 object-contain drop-shadow-[0_20px_25px_var(--color-media)] max-[1280px]:right-px max-[1280px]:-bottom-0.5 max-[1280px]:size-[105px] max-[1280px]:rotate-6 max-[1280px]:drop-shadow-none"
								src={companion}
								width="1254"
								height="1254"
								decoding="async"
								alt=""
							/>
							<span className="pointer-events-none absolute top-50 left-[15px] rotate-12 text-[34px] text-portal-glow max-[1280px]:top-[53px] max-[1280px]:left-[3px] max-[1280px]:rotate-0 max-[1280px]:text-[29px]">
								✦
							</span>
							<span className="pointer-events-none absolute top-52 right-[25px] rotate-[-15deg] text-[54px] text-portal-glow max-[1280px]:hidden">
								✧
							</span>
						</div>
						<p className="m-0 absolute -bottom-1 left-12.5 text-sm leading-[1.65] text-muted max-[1280px]:hidden">
							A curious world. Unexpected discoveries.
							<br />
							And a place to make yourself at home.
						</p>
					</div>
					<div className="relative isolate mt-5 min-h-170 rounded-[60px_14px_50px_14px] bg-paper px-[43px] pt-11 pb-8 shadow-account-panel-desktop max-[1280px]:mx-auto max-[1280px]:mt-0 max-[1280px]:w-[min(100%_-_32px,460px)] max-[1280px]:rounded-[42px_10px_34px_10px] max-[1280px]:p-[25px] max-[1280px]:pt-[26px] max-[1280px]:shadow-account-panel-mobile">
						<ArtworkImage
							className="pointer-events-none absolute -top-[75px] -right-[54px] -z-1 size-37.5 rotate-17 object-contain drop-shadow-[0_8px_20px_var(--color-media)] max-[1280px]:hidden"
							src={lantern}
							width="1254"
							height="1254"
							decoding="async"
							alt=""
						/>
						{form}
					</div>
				</section>
			</main>
			<footer className="mx-auto flex w-[min(1120px,100%_-_48px)] items-center justify-between gap-6 border-t border-border-dark py-[25px] text-[11px] text-muted max-[1280px]:w-[calc(100%_-_40px)] max-[1280px]:flex-col max-[1280px]:gap-3 max-[1280px]:py-6 max-[1280px]:text-center">
				<p className="m-0">A world of possibilities. Your place in Serakki.</p>
				<nav className="flex gap-[22px] max-[1280px]:gap-4.5 max-[1280px]:text-[10px]">
					<Link to="/legal/terms">Terms of Service</Link>
					<Link to="/legal/license">License</Link>
					<Link to="/legal/privacy">Privacy Policy</Link>
				</nav>
				<span>Made by Marek Hanzal.</span>
			</footer>
		</div>
	);
}
