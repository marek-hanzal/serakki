import { ArrowUpRight } from "lucide-react";
import { Link } from "@tanstack/react-router";
import { ArtworkImage } from "~/site-artwork/ui/ArtworkImage";
import { readWebsiteImageSourceFn } from "~/site-playground/config/websitePlayground";

/** Browser play is its own offer, separate from the native Mini downloads. */
export function OnlineInvitation({ fullGameHref }: { readonly fullGameHref: string }) {
	return (
		<section
			className="w-[1120px] mt-[20px] mb-[120px] scroll-mt-[48px] max-[1280px]:w-[calc(100%_-_40px)] max-[1280px]:mt-[60px] max-[1280px]:mb-[80px] mx-auto"
			id="online"
			data-ui="OnlineInvitation"
		>
			<div className="grid grid-cols-[minmax(0,_1fr)_380px] items-center gap-[70px] max-[1280px]:grid-cols-1 max-[1280px]:gap-[20px]">
				<div>
					<h2 className="mt-0 mx-0 mb-[28px] text-[64px] max-[1280px]:text-[clamp(34px,9.5vw,48px)] max-[1280px]:leading-[1.08] max-[1280px]:text-balance">
						Welcome to
						<br />
						<em className="inline-block">Serakki Hub.</em>
					</h2>
					<p className="max-w-[580px] text-[20px] leading-[1.7] text-muted max-[1280px]:text-[17px]">
						Create your account, choose your game, and play in your browser. No
						installation needed.
					</p>
				</div>
				<ArtworkImage
					className="w-[380px] h-[380px] object-contain max-[1280px]:size-[270px] max-[1280px]:mx-auto drop-shadow-[0_20px_40px_var(--color-media)]"
					src={readWebsiteImageSourceFn("world-workshop-portal")}
					width="1254"
					height="1254"
					loading="lazy"
					alt="A portal opening into a world ready to explore."
				/>
			</div>
			<div className="grid grid-cols-2 gap-[70px] mt-[40px] max-[1280px]:grid-cols-1 max-[1280px]:gap-[38px] max-[1280px]:mt-[20px]">
				<article className="flex flex-col items-start border-t border-t-border-dark pt-[28px]">
					<h3 className="mt-0 mx-0 mb-[18px] font-bold text-[34px] leading-[1.15] font-display tracking-[-0.04em] max-[1280px]:text-[30px]">
						Serakki Mini
					</h3>
					<p className="mt-0 mx-0 mb-[28px] text-[16px] leading-[1.75] text-muted">
						Mini has its own world of combinations and discoveries. Explore the games
						available in the catalog.
					</p>
					<Link
						data-action="browse games"
						className="flex items-center justify-between gap-[50px] min-h-[58px] py-[14px] px-[24px] rounded-[10px] bg-accent text-ink text-[17px] font-bold hover:bg-paper mt-auto"
						to="/my/dashboard/catalog"
					>
						Browse games
						<ArrowUpRight className="size-[24px] shrink-0" />
					</Link>
				</article>
				<article className="flex flex-col items-start border-t border-t-border-dark pt-[28px]">
					<h3 className="mt-0 mx-0 mb-[18px] font-bold text-[34px] leading-[1.15] font-display tracking-[-0.04em] max-[1280px]:text-[30px]">
						Serakki
					</h3>
					<p className="mt-0 mx-0 mb-[28px] text-[16px] leading-[1.75] text-muted">
						The full game takes you further. It requires a paid licence and is still in
						development.
					</p>
					<a
						className="py-[18px] text-accent font-[650] mt-auto"
						href={fullGameHref}
					>
						Discover the full game{" "}
						<ArrowUpRight className="ml-[0.25em] inline-block size-[1.15em] shrink-0 align-[-0.2em]" />
					</a>
				</article>
			</div>
			<div className="flex gap-[35px] mt-[40px] text-[15px] max-[1280px]:flex-col max-[1280px]:gap-[18px]">
				<Link
					to="/register"
					className="underline underline-offset-[4px]"
				>
					Create your free account{" "}
					<ArrowUpRight className="ml-[0.25em] inline-block size-[1.15em] shrink-0 align-[-0.2em]" />
				</Link>
				<Link
					to="/login"
					className="underline underline-offset-[4px]"
				>
					Already have an account? Sign in{" "}
					<ArrowUpRight className="ml-[0.25em] inline-block size-[1.15em] shrink-0 align-[-0.2em]" />
				</Link>
			</div>
		</section>
	);
}
