import {
	Body,
	Column,
	Container,
	Head,
	Heading,
	Html,
	pixelBasedPreset,
	Preview,
	Row,
	Section,
	Tailwind,
	Text,
} from "react-email";
import type { ReactNode } from "react";

const theme = {
	presets: [
		pixelBasedPreset,
	],
	theme: {
		extend: {
			colors: {
				canvas: "#1c1223",
				paper: "#f7f0e4",
				ink: "#28192e",
				accent: "#f39ecc",
				muted: "#c9bacb",
				"muted-paper": "#685969",
				"border-paper": "#d0c7cc",
				"link-paper": "#825275",
			},
			fontFamily: {
				sans: [
					"Avenir Next",
					"Avenir",
					"Segoe UI",
					"Arial",
					"sans-serif",
				],
			},
		},
	},
};

/** Server email composition: artwork adds no layout, and all critical content stays on opaque paper. */
export function AccountMailLayout({
	name,
	email,
	preview,
	title,
	emphasis,
	artworkUrl,
	variant,
	children,
}: AccountMailLayout.Props) {
	return (
		<Html lang="en">
			<Head>
				<meta
					name="viewport"
					content="width=device-width, initial-scale=1"
				/>
				<meta
					name="color-scheme"
					content="light"
				/>
			</Head>
			<Preview>{preview}</Preview>
			<Tailwind config={theme}>
				<Body
					className="m-0 bg-canvas px-3 py-8 font-sans"
					style={{
						backgroundImage:
							artworkUrl === undefined
								? undefined
								: `linear-gradient(90deg, #1c1223 0%, rgba(28,18,35,0.92) 30%, rgba(28,18,35,0.25) 65%, rgba(28,18,35,0.05) 100%), url('${artworkUrl}')`,
						backgroundRepeat: "no-repeat",
						backgroundPosition:
							variant === "auth"
								? "center, calc(50% + 210px) 12px"
								: "center, calc(50% + 235px) 32px",
						backgroundSize:
							variant === "auth"
								? "100% 100%, 660px 660px"
								: "100% 100%, 720px 720px",
					}}
				>
					<Container className="mx-auto w-full max-w-[560px] table-fixed">
						<Section>
							<Row>
								<Column className="px-6 pb-6">
									<Text className="m-0 text-[30px] leading-[38px] font-bold tracking-[-1px] text-paper">
										{name} <span className="text-[22px] text-accent">✦</span>
									</Text>
								</Column>
							</Row>
						</Section>
						<Section>
							<Row>
								<Column className="px-6 pb-8">
									<Heading
										as="h1"
										className="m-0 text-[44px] leading-[46px] font-bold tracking-[-1.5px] text-paper"
										style={{
											textShadow: "0 2px 16px #1c1223",
										}}
									>
										{title}
										<br />
										<span className="text-accent">{emphasis}</span>
									</Heading>
								</Column>
							</Row>
						</Section>
						<Section className="rounded-[32px_8px_32px_8px] bg-paper text-ink">
							<Row>
								<Column className="px-6 pt-9 pb-7">{children}</Column>
							</Row>
						</Section>
						<Section className="text-muted">
							<Row>
								<Column className="px-6 pt-5">
									<Text className="m-0 text-center text-[11px] leading-[18px]">
										For <span className="break-all">{email}</span>
										{" · "}Made by Marek Hanzal.
									</Text>
								</Column>
							</Row>
						</Section>
					</Container>
				</Body>
			</Tailwind>
		</Html>
	);
}

export namespace AccountMailLayout {
	export interface Props {
		readonly name: string;
		readonly email: string;
		readonly preview: string;
		readonly title: string;
		readonly emphasis: string;
		readonly artworkUrl?: string;
		readonly variant: "auth" | "welcome";
		readonly children: ReactNode;
	}
}
