import { mkdir, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { Effect } from "effect";
import { miniDownloadPlatforms } from "../../src/download/config/miniDownloadPlatforms";
import { homeProductFacts } from "../../src/home/config/homeProductFacts";
import { serakkiLicense } from "../../src/legal/config/serakkiLicense";
import { serakkiPrivacyPolicy } from "../../src/legal/config/serakkiPrivacyPolicy";
import type { LegalSection } from "../../src/legal/type/LegalSection";
import { siteIdentity } from "../../src/site-head/config/siteIdentity";

/** Native files work on static hosting; the full reference composes the same page strings. */
export const writeWebsiteAgentDocumentsFx = Effect.fn("writeWebsiteAgentDocumentsFx")(
	(publicRoot: string) =>
		Effect.tryPromise({
			try: async () => {
				const home = readHomeMarkdownFn();
				const license = readLicenseMarkdownFn();
				const privacy = readPrivacyMarkdownFn();
				const documents = [
					[
						"llms.txt",
						readLlmsIndexFn(),
					],
					[
						"index.md",
						home,
					],
					[
						"license/index.md",
						license,
					],
					[
						"privacy/index.md",
						privacy,
					],
					[
						"llms-full.txt",
						[
							home,
							license,
							privacy,
						].join("\n\n---\n\n"),
					],
				] as const;
				await Promise.all(
					documents.map(async ([path, content]) => {
						const target = join(publicRoot, path);
						await mkdir(dirname(target), {
							recursive: true,
						});
						await writeFile(target, `${content.trim()}\n`, "utf8");
					}),
				);
			},
			catch: (cause) => cause,
		}),
);

function readHomeMarkdownFn() {
	return [
		"# Serakki",
		`> ${siteIdentity.description}`,
		`Canonical page: ${siteIdentity.origin}/\n\nThis is the factual text reference for the illustrated homepage.`,
		"## Play and experiment",
		homeProductFacts.playActions.join(" "),
		"Serakki is an offline, data-driven economy game for desktop. Combine items on a Board, discover recipes and run production. The website includes interactive Board, production and Editor previews; these require JavaScript. The native desktop game is a separate application.",
		"## Serakki Mini",
		"Serakki Mini is free to download for Windows, Mac and Linux. It plays offline and does not include the Editor.",
		homeProductFacts.miniBoundary,
		"## The full Serakki game",
		homeProductFacts.experienceDescription
			.map((part) => (typeof part === "string" ? part : part.emphasis))
			.join(""),
		homeProductFacts.experienceFeatures
			.map((feature) => `- ${feature.title}: ${feature.description}`)
			.join("\n"),
		homeProductFacts.experienceStatus,
		`${homeProductFacts.experienceSteam}. The Steam store page is not linked yet.`,
		"## Create and share worlds",
		homeProductFacts.editor.invent,
		homeProductFacts.editor.play,
		homeProductFacts.editor.share,
		"## Agents and MCP",
		homeProductFacts.agents.context,
		homeProductFacts.agents.create,
		homeProductFacts.agents.play,
		homeProductFacts.agents.inspect,
		"Agent tools are an optional authoring feature. Artwork generation uses the connected agent's image tools; the Editor's MCP can import artwork, return actual artwork previews and capture Board screenshots.",
		"MCP connections belong to the desktop Editor. The website's Editor preview uses a temporary in-memory project; it does not provide native project import, Build, filesystem access or an MCP server. The website's Boards are independent sessions; items cannot be transferred between them.",
		"## Download Serakki Mini",
		`${serakkiLicense.miniDownloadNotice} [License · ${serakkiLicense.version}](${siteIdentity.origin}/license/index.md).`,
		miniDownloadPlatforms
			.map(
				(platform) =>
					`- [${platform.name}: ${platform.format}](${platform.href})\n- [${platform.name}: ${platform.alternativeLabel.replace(" ↗", "")}](${platform.alternativeHref})`,
			)
			.join("\n"),
		"The Mac downloads are for Apple Silicon (ARM64). Windows downloads are x64. Linux has x64 and ARM64 AppImages. These links resolve the latest published Mini release; the full game is not offered as a download here.",
		"## Creator and community",
		`[${siteIdentity.madeIn.label}](${siteIdentity.madeIn.href}).`,
		`Created by ${siteIdentity.author}.\n\n- [Discord](${siteIdentity.discord})\n- [YouTube](${siteIdentity.youtube})\n- [Contact support](${siteIdentity.contact})`,
		"## Legal pages",
		`- [License](${siteIdentity.origin}/license/index.md): Application end user license agreement.\n- [Privacy Policy](${siteIdentity.origin}/privacy/index.md): ${serakkiPrivacyPolicy.description}`,
	].join("\n\n");
}

function readLegalSectionsMarkdownFn(sections: readonly LegalSection[]) {
	return sections.flatMap((section) => [
		`## ${section.title}`,
		...section.paragraphs,
		...(section.items
			? [
					section.items.map((item) => `- ${item}`).join("\n"),
				]
			: []),
		...(section.links
			? [
					section.links.map((link) => `[${link.label}](${link.href})`).join(" · "),
				]
			: []),
	]);
}

function readPrivacyMarkdownFn() {
	return [
		`# ${serakkiPrivacyPolicy.title}`,
		`Canonical page: ${siteIdentity.origin}/privacy/`,
		`Last updated ${serakkiPrivacyPolicy.updatedAt}`,
		serakkiPrivacyPolicy.summary,
		...readLegalSectionsMarkdownFn(serakkiPrivacyPolicy.sections),
		`Privacy contact: [support@serakki.dev](${siteIdentity.contact}).`,
	].join("\n\n");
}

function readLicenseMarkdownFn() {
	return [
		`# ${serakkiLicense.title}`,
		`Canonical page: ${siteIdentity.origin}/license/`,
		`Version ${serakkiLicense.version}`,
		serakkiLicense.applicationStart,
		serakkiLicense.summary,
		...readLegalSectionsMarkdownFn(serakkiLicense.sections),
		`Contact: [support@serakki.dev](${siteIdentity.contact}). Official community: [Discord](${siteIdentity.discord}). Steam terms: [Steam Subscriber Agreement](https://store.steampowered.com/subscriber_agreement/). Consumer dispute resolution: [ČOI](https://coi.gov.cz/informace-o-adr/).`,
	].join("\n\n");
}

function readLlmsIndexFn() {
	return [
		"# Serakki",
		`> ${siteIdentity.description}`,
		`This file indexes the website's native Markdown references. ${homeProductFacts.experienceStatus} Desktop Editor MCP capabilities are separate from the browser previews.`,
		"## Product",
		`- [Serakki homepage reference](${siteIdentity.origin}/index.md): The full game, the original Serakki world, DLC, the Editor, Mini, community worlds, MCP and desktop downloads.`,
		"## Downloads",
		`${serakkiLicense.miniDownloadNotice} [License · ${serakkiLicense.version}](${siteIdentity.origin}/license/index.md).`,
		miniDownloadPlatforms
			.map(
				(platform) =>
					`- [Serakki Mini for ${platform.name}](${platform.href}): ${platform.format}.`,
			)
			.join("\n"),
		"## Optional",
		`- [Complete website reference](${siteIdentity.origin}/llms-full.txt): Homepage and both legal pages in one text response.\n- [License](${siteIdentity.origin}/license/index.md): Application end user license agreement.\n- [Privacy Policy](${siteIdentity.origin}/privacy/index.md): ${serakkiPrivacyPolicy.description}`,
	].join("\n\n");
}
