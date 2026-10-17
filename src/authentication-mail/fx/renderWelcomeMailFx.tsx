import { Button, Heading, Hr, Link, render, Section, Text, toPlainText } from "react-email";
import { Effect } from "effect";
import { miniDownloadPlatforms } from "~/site-download/config/miniDownloadPlatforms";
import { AccountMailLayout } from "../template/AccountMailLayout";
import { MailError } from "../error/MailError";
import { WelcomeMailLinks } from "../constant/WelcomeMailLinks";
import { LegalMailAttachments } from "../constant/LegalMailAttachments";
import type { MailContent } from "../type/MailContent";

function WelcomeEmail({
	name,
	email,
	dashboardUrl,
	fullGameUrl,
	artworkUrl,
}: {
	readonly name: string;
	readonly email: string;
	readonly dashboardUrl: string;
	readonly fullGameUrl: string;
	readonly artworkUrl?: string;
}) {
	return (
		<AccountMailLayout
			name={name}
			email={email}
			title="Make yourself"
			emphasis="at home."
			preview="Your Serakki account is ready. Start with Mini, a free merge and crafting adventure."
			artworkUrl={artworkUrl}
			variant="welcome"
		>
			<Text className="m-0 mb-6 text-base leading-[26px]">
				Your account is ready. We’re glad you’re here — there’s a whole world of
				combinations waiting to surprise you.
			</Text>
			<Heading
				as="h2"
				className="m-0 mb-3 text-[28px] leading-8 font-bold tracking-[-0.5px]"
			>
				Start with Mini. It’s free.
			</Heading>
			<Text className="m-0 mb-6 text-base leading-[26px]">
				Serakki Mini is a complete merge and crafting adventure. Try a combination, follow a
				discovery, and see where it takes you.
			</Text>
			<Section className="mb-6 rounded-xl bg-[#efe3ed]">
				<Text className="m-0 px-5 pt-4 pb-2 text-base leading-6 font-bold">
					Your games, together in My
				</Text>
				<Text className="m-0 px-5 pb-4 text-sm leading-[22px]">
					My brings the game catalog and your licenses together. Take a look around and
					find your next world.
				</Text>
			</Section>
			<Section className="text-center">
				<Button
					href={dashboardUrl}
					className="rounded-lg bg-accent px-6 py-4 text-base leading-[22px] font-bold text-ink no-underline"
				>
					Open My catalog
				</Button>
			</Section>
			<Text className="m-0 mt-6 mb-2 text-center text-sm leading-[22px] font-bold">
				Take Mini offline, too.
			</Text>
			<Text className="m-0 mb-3 text-center text-sm leading-[22px] text-muted-paper">
				Download it for your computer and play without an internet connection.
			</Text>
			<Text className="m-0 text-center text-sm leading-[22px]">
				{miniDownloadPlatforms.map((platform, index) => (
					<span key={platform.id}>
						{index === 0 ? null : " · "}
						<Link
							href={platform.href}
							className="font-bold text-link-paper underline"
						>
							{platform.name === "Mac" ? "macOS · Apple Silicon" : platform.name}
						</Link>
					</span>
				))}
			</Text>
			<Hr className="my-7 border-border-paper" />
			<Heading
				as="h2"
				className="m-0 mb-3 text-[26px] leading-8 font-bold tracking-[-0.5px]"
			>
				Curious what comes next?
			</Heading>
			<Text className="m-0 mb-3 text-base leading-[26px]">
				The full Serakki goes further: a bigger world of combinations, dungeons and rare
				discoveries, plus Studio to make worlds of your own.
			</Text>
			<Text className="m-0 mb-4 text-sm leading-[22px] text-muted-paper">
				The full game requires a separate paid license and is still in development. Your
				free account is a place to begin.
			</Text>
			<Text className="m-0 text-sm leading-[22px]">
				<Link
					href={fullGameUrl}
					className="font-bold text-link-paper underline"
				>
					Discover the full Serakki →
				</Link>
			</Text>
			<Hr className="my-7 border-border-paper" />
			<Text className="m-0 mb-2 text-sm leading-[22px] font-bold">
				The paperwork, all in one place.
			</Text>
			<Text className="m-0 text-xs leading-5 text-muted-paper">
				We’ve attached the current Terms of Service, application license and Privacy Policy
				as Markdown files for your records.
			</Text>
		</AccountMailLayout>
	);
}

export const renderWelcomeMailFx = Effect.fn("renderWelcomeMailFx")(
	(props: {
		readonly name: string;
		readonly email: string;
		readonly origin: string;
		readonly artworkUrl?: string;
	}) =>
		Effect.tryPromise({
			try: async (): Promise<MailContent> => {
				const html = await render(
					<WelcomeEmail
						name={props.name}
						email={props.email}
						dashboardUrl={new URL(WelcomeMailLinks.dashboard, props.origin).href}
						fullGameUrl={new URL(WelcomeMailLinks.fullGame, props.origin).href}
						artworkUrl={props.artworkUrl}
					/>,
				);
				return {
					subject: `Make yourself at home — ${props.name}`,
					html,
					text: toPlainText(html, {
						wordwrap: false,
					}),
					attachments: LegalMailAttachments,
				};
			},
			catch: () =>
				new MailError({
					reason: "unavailable",
				}),
		}),
);
