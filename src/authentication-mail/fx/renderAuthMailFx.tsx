import {
	Body,
	Button,
	Column,
	Container,
	Head,
	Heading,
	Hr,
	Html,
	Link,
	pixelBasedPreset,
	Preview,
	Row,
	render,
	Section,
	Tailwind,
	Text,
	toPlainText,
} from "react-email";
import { Effect } from "effect";
import { AuthMailError } from "../error/AuthMailError";

// Email clients need resolved colors and pixel dimensions rather than the site's CSS variables.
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

function MagicLinkEmail({
	name,
	email,
	url,
	registration,
	action,
	artworkUrl,
}: renderAuthMailFx.Props & {
	readonly action: string;
}) {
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
			<Preview>{`${action} to continue to Serakki. Your link expires in 15 minutes.`}</Preview>
			<Tailwind config={theme}>
				<Body
					className="m-0 bg-canvas px-3 py-8 font-sans"
					style={{
						backgroundImage:
							artworkUrl === undefined
								? undefined
								: `linear-gradient(90deg, #1c1223 0%, rgba(28,18,35,0.92) 30%, rgba(28,18,35,0.25) 65%, rgba(28,18,35,0.05) 100%), url('${artworkUrl}')`,
						backgroundRepeat: "no-repeat",
						backgroundPosition: "center, calc(50% + 210px) 12px",
						backgroundSize: "100% 100%, 660px 660px",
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
										{registration ? "Your next" : "Welcome"}
										<br />
										<span className="text-accent">
											{registration ? "what if?" : "back."}
										</span>
									</Heading>
								</Column>
							</Row>
						</Section>
						<Section className="rounded-[32px_8px_32px_8px] bg-paper text-ink">
							<Row>
								<Column className="px-6 pt-9 pb-7">
									<Text className="m-0 mb-7 text-base leading-[26px]">
										{registration
											? "A world of possibilities is waiting. Confirm your email to finish creating your Serakki account."
											: "Ready to see where your next idea takes you? Use the link below to sign in to your Serakki account."}
									</Text>
									<Section className="text-center">
										<Button
											href={url}
											className="rounded-lg bg-accent px-6 py-4 text-base leading-[22px] font-bold text-ink no-underline"
										>
											{action}
										</Button>
									</Section>
									<Text className="m-0 mt-6 text-center text-sm leading-[22px] text-muted-paper">
										Open this link in the browser where you requested it. It
										expires in 15 minutes and can only be used once.
									</Text>
									<Text className="m-0 mt-2 text-center text-xs leading-5 text-muted-paper">
										If you did not request this email, you can safely ignore it.
									</Text>
									<Hr className="my-6 border-border-paper" />
									<Text className="m-0 text-xs leading-5 text-muted-paper">
										Button not working? Copy and paste this link into the same
										browser:
									</Text>
									<Text className="m-0 mt-2 text-xs leading-5 break-all">
										<Link
											href={url}
											className="break-all text-link-paper underline"
										>
											{url}
										</Link>
									</Text>
								</Column>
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

/** React Email owns HTML compatibility and plain-text conversion; rendering never admits or fetches a link. */
export const renderAuthMailFx = Effect.fn("renderAuthMailFx")((props: renderAuthMailFx.Props) =>
	Effect.tryPromise({
		try: async () => {
			const action = props.registration ? "Confirm your email" : "Sign in";
			const html = await render(
				<MagicLinkEmail
					{...props}
					action={action}
				/>,
			);
			return {
				subject: `${action} — ${props.name}`,
				html,
				text: toPlainText(html, {
					wordwrap: false,
				}),
			};
		},
		catch: () =>
			new AuthMailError({
				reason: "unavailable",
			}),
	}),
);

export namespace renderAuthMailFx {
	export interface Props {
		readonly name: string;
		readonly email: string;
		readonly url: string;
		readonly registration: boolean;
		readonly artworkUrl?: string;
	}
}
