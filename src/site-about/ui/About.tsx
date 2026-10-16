import { ArrowUpRight } from "lucide-react";
import { readWebsiteImageSourceFn } from "~/site-playground/config/websitePlayground";
export function About() {
	return (
		<div
			data-ui="About"
			className="home-maker mx-auto mt-0 mb-[55px] w-[1020px] max-[1280px]:mb-[40px] max-[1280px]:w-[min(calc(100%_-_48px),720px)]"
		>
			<div
				className="mx-auto flex max-w-[780px] items-center gap-9 max-[1280px]:flex-col max-[1280px]:gap-[24px]"
				id="about"
			>
				<img
					className="h-[120px] w-[100px] object-cover object-[50%_38%] rounded-[50px_50px_12px_12px] shadow-[0_0_0_1px_color-mix(in_srgb,var(--color-portal-glow)_22%,transparent),0_10px_40px_color-mix(in_srgb,var(--color-portal-glow)_8%,transparent)] max-[1280px]:h-[180px] max-[1280px]:w-[150px] max-[1280px]:rounded-[75px_75px_16px_16px]"
					src={readWebsiteImageSourceFn("marek")}
					width="480"
					height="640"
					loading="lazy"
					alt="Marek Hanzal, creator of Serakki."
				/>
				<p className="m-0 text-[15px] text-muted">
					<strong className="font-normal text-paper">
						Hi, I’m Marek. I’m making Serakki.
					</strong>{" "}
					I love wild ideas and carefully thought-out details. Making a game has been a
					dream of mine for a long time. I’m taking my time to make something I’m proud of
					— and I hope you’ll feel at home here.
				</p>
			</div>
			<div
				className="mt-[50px] border-t border-border-dark pt-[25px] text-[12px] text-muted [border-image:linear-gradient(to_right,transparent,var(--color-border-dark)_20%,var(--color-border-dark)_80%,transparent)_1] max-[1280px]:mt-[30px]"
				id="credits"
			>
				<p className="mx-auto mb-[16px] max-w-[780px] text-center">
					Created by Marek Hanzal. Authorship and direction of the architecture, code and
					product are mine, with help from these tools and resources.
				</p>
				<dl className="m-0 flex justify-around text-center max-[1280px]:grid max-[1280px]:grid-cols-2 max-[1280px]:gap-[24px]">
					<div>
						<dt className="mb-[4px] text-[color:color-mix(in_srgb,var(--color-portal-glow)_35%,var(--color-muted))]">
							Game assets
						</dt>
						<dd className="m-0 text-paper">
							<a href="https://openai.com/">
								GPT Images 2.5{" "}
								<ArrowUpRight className="ml-[0.25em] inline-block size-[1.15em] shrink-0 align-[-0.2em]" />
							</a>
						</dd>
					</div>
					<div>
						<dt className="mb-[4px] text-[color:color-mix(in_srgb,var(--color-portal-glow)_35%,var(--color-muted))]">
							Music
						</dt>
						<dd className="m-0 text-paper">
							<a href="https://suno.com/">
								Suno{" "}
								<ArrowUpRight className="ml-[0.25em] inline-block size-[1.15em] shrink-0 align-[-0.2em]" />
							</a>
						</dd>
					</div>
					<div>
						<dt className="mb-[4px] text-[color:color-mix(in_srgb,var(--color-portal-glow)_35%,var(--color-muted))]">
							Development assistance
						</dt>
						<dd className="m-0 text-paper">
							<a href="https://openai.com/">
								GPT 5.4–5.6 &amp; Astra{" "}
								<ArrowUpRight className="ml-[0.25em] inline-block size-[1.15em] shrink-0 align-[-0.2em]" />
							</a>
						</dd>
					</div>
					<div>
						<dt className="mb-[4px] text-[color:color-mix(in_srgb,var(--color-portal-glow)_35%,var(--color-muted))]">
							Some sound effects
						</dt>
						<dd className="m-0 text-paper">
							<a href="https://mixkit.co/">
								Mixkit{" "}
								<ArrowUpRight className="ml-[0.25em] inline-block size-[1.15em] shrink-0 align-[-0.2em]" />
							</a>{" "}
							&amp;{" "}
							<a href="https://kenney.nl/">
								Kenney{" "}
								<ArrowUpRight className="ml-[0.25em] inline-block size-[1.15em] shrink-0 align-[-0.2em]" />
							</a>
						</dd>
					</div>
				</dl>
			</div>
		</div>
	);
}
