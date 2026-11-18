import { readWebsiteImageSourceFn } from "~web/site-playground/fn/readWebsiteImageSourceFn";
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
				<p className="m-0 text-[17px] leading-[1.7] text-muted max-[1280px]:text-[16px]">
					<strong className="font-normal text-paper">
						Hi, I’m Marek. I’m making Serakki.
					</strong>{" "}
					I love wild ideas and carefully thought-out details. Making a game has been a
					dream of mine for a long time. I’m taking my time to make something I’m proud of
					— and I hope you’ll feel at home here.
				</p>
			</div>
		</div>
	);
}
