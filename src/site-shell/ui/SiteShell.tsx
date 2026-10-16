import { ArrowUpRight } from "lucide-react";
import { SiteHeader } from "./SiteHeader";
import { readDataUiFn } from "~/ui/fn/readDataUiFn";
import { readWebsiteImageSourceFn } from "~/site-playground/config/websitePlayground";
import "~/site-shell/style/home-footer.css";
import { ArtworkImage } from "~/site-artwork/ui/ArtworkImage";
import type { ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { About } from "~/site-about/ui/About";
import { siteIdentity } from "~/site-head/config/siteIdentity";

/** The mounted composition owns its layout; a pending destination must not restyle it. */
export function SiteShell({
	children,
	home = false,
}: {
	readonly children: ReactNode;
	readonly home?: boolean;
}) {
	return (
		<>
			<SiteHeader />
			<main
				className="data-[ui-document=true]:pt-(--site-header-height)"
				{...readDataUiFn({
					dataUi: "SiteMain",
					state: {
						document: !home,
					},
				})}
			>
				{children}
			</main>
			<div className="relative isolate overflow-x-clip has-[[data-ui=About]]:pt-[75px] max-[1280px]:has-[[data-ui=About]]:pt-[60px]">
				{home && (
					<>
						<div className="maker-atmosphere pointer-events-none absolute inset-x-0 -top-40 bottom-0 -z-10 overflow-clip">
							<ArtworkImage
								className="absolute top-[155px] left-[calc(50%_-_955px)] size-[430px] -rotate-15 object-contain opacity-24 [filter:blur(7px)_drop-shadow(18px_20px_30px_var(--color-media))] max-[1280px]:top-[340px] max-[1280px]:left-[-110px]"
								src={readWebsiteImageSourceFn("world-lantern")}
								width="1254"
								height="1254"
								loading="lazy"
								alt=""
							/>
							<ArtworkImage
								className="absolute right-[calc(50%_-_1170px)] bottom-[-380px] size-[710px] rotate-18 object-contain opacity-13 blur-[16px] max-[1280px]:right-[-320px]"
								src={readWebsiteImageSourceFn("world-tree")}
								width="1254"
								height="1254"
								loading="lazy"
								alt=""
							/>
						</div>
						<About />
					</>
				)}
				<footer
					data-ui="SiteFooter"
					className="relative mx-auto flex w-(--container-page) items-center justify-between gap-5 border-t border-border-dark py-[30px] text-[12px] text-muted max-[1280px]:grid max-[1280px]:w-[min(100%_-_40px,720px)] max-[1280px]:grid-cols-2 max-[1280px]:gap-x-3 max-[1280px]:gap-y-[18px] max-[1280px]:pt-7 max-[1280px]:pb-[calc(36px_+_env(safe-area-inset-bottom))] max-[1280px]:text-center"
				>
					<Link
						className="font-display text-[30px] font-bold tracking-[-1.5px] max-[1280px]:col-span-full max-[1280px]:mb-3 max-[1280px]:w-full"
						to="/"
					>
						Serakki
						<span className="ml-[7px] inline-block align-top text-[18px] text-accent">
							✦
						</span>
					</Link>
					<Link to="/register">Create an account</Link>
					<Link to="/login">Sign in</Link>
					<Link to="/legal/license">License</Link>
					<Link to="/legal/terms">Terms of Service</Link>
					<Link to="/legal/privacy">Privacy Policy</Link>
					<a href={siteIdentity.youtube}>
						YouTube{" "}
						<ArrowUpRight className="ml-[0.25em] inline-block size-[1.15em] shrink-0 align-[-0.2em]" />
					</a>
					<a href={siteIdentity.discord}>
						Discord{" "}
						<ArrowUpRight className="ml-[0.25em] inline-block size-[1.15em] shrink-0 align-[-0.2em]" />
					</a>
					<a
						className="max-[1280px]:col-span-full max-[1280px]:mt-1"
						href={siteIdentity.contact}
					>
						support@serakki.dev
					</a>
					<div className="grid justify-items-end gap-2 max-[1280px]:col-span-full max-[1280px]:w-full max-[1280px]:justify-items-center max-[1280px]:text-center">
						<p className="m-0">Made by {siteIdentity.author}.</p>
						<a
							className="inline-flex items-center gap-1.5 font-semibold whitespace-nowrap text-accent hover:text-accent-hover"
							href={siteIdentity.madeIn.href}
						>
							<span>✦</span> {siteIdentity.madeIn.label}{" "}
							<ArrowUpRight className="ml-[0.25em] inline-block size-[1.15em] shrink-0 align-[-0.2em]" />
						</a>
					</div>
				</footer>
			</div>
		</>
	);
}
