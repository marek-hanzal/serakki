import { SiteHeader } from "./SiteHeader";
import { SiteFooter } from "./SiteFooter";
import { readDataUiFn } from "~/primitive/fn/readDataUiFn";
import { readWebsiteImageSourceFn } from "~web/site-artwork/fn/readWebsiteImageSourceFn";
import "~web/site-shell/style/home-footer.css";
import { ArtworkImage } from "~web/site-artwork/ui/ArtworkImage";
import type { ReactNode } from "react";
import { About } from "~web/site-about/ui/About";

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
				<SiteFooter />
			</div>
		</>
	);
}
