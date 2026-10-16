import { mkdir, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { Effect } from "effect";
import { miniDownloadPlatforms } from "~/site-download/config/miniDownloadPlatforms";
import { homeProductFacts } from "~/site-home/config/homeProductFacts";
import { fileURLToPath } from "node:url";
import { readLegalMarkdownDocumentFx } from "./readLegalMarkdownDocumentFx";
import type { LegalDocumentContent } from "~/legal-document/type/LegalDocumentContent";
import { siteIdentity } from "~/site-head/config/siteIdentity";

/** Public agent references link to the canonical legal pages instead of repeating their text. */
export const writeWebsiteAgentDocumentsFx = Effect.fn("writeWebsiteAgentDocumentsFx")(function* (
	publicRoot: string,
) {
	const serakkiLicense = yield* readLegalMarkdownDocumentFx(
		fileURLToPath(new URL("../../../EULA.md", import.meta.url)),
	);
	const serakkiTerms = yield* readLegalMarkdownDocumentFx(
		fileURLToPath(new URL("../../../TERMS.md", import.meta.url)),
	);
	const serakkiPrivacyPolicy = yield* readLegalMarkdownDocumentFx(
		fileURLToPath(new URL("../../../PRIVACY.md", import.meta.url)),
	);
	return yield* Effect.tryPromise({
		try: async () => {
			const home = readHomeMarkdownFn(serakkiLicense, serakkiTerms, serakkiPrivacyPolicy);
			const documents = [
				[
					"llms.txt",
					readLlmsIndexFn(serakkiLicense, serakkiTerms, serakkiPrivacyPolicy),
				],
				[
					"index.md",
					home,
				],
				[
					"llms-full.txt",
					home,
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
	});
});

function readHomeMarkdownFn(
	serakkiLicense: LegalDocumentContent,
	serakkiTerms: LegalDocumentContent,
	serakkiPrivacyPolicy: LegalDocumentContent,
) {
	return [
		"# Serakki",
		`> ${siteIdentity.description}`,
		`Canonical page: ${siteIdentity.origin}/\n\nThis is the factual text reference for the illustrated homepage.`,
		"## Play and experiment",
		homeProductFacts.playActions.join(" "),
		"Serakki is a data-driven economy game for browser and desktop. Combine items on a Board, discover recipes and run production. The website includes interactive Board, production and Editor previews; these require JavaScript. The native desktop game is a separate application.",
		"## Serakki Mini",
		"Serakki Mini is available as a free download for Windows, Mac and Linux. It plays offline and does not include the Editor. The online account dashboard provides access to the game catalog.",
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
		"## Play online",
		`[Browse games](${siteIdentity.origin}/my/dashboard/catalog). [Create a free account](${siteIdentity.origin}/register) or [sign in](${siteIdentity.origin}/login). The full Serakki game requires a paid licence.`,
		"## Download Serakki Mini",
		`${serakkiLicense.downloadNotice} [License · ${serakkiLicense.version}](${siteIdentity.origin}/legal/license).`,
		miniDownloadPlatforms
			.map(
				(platform) =>
					`- [${platform.name}: ${platform.format}](${platform.href})\n- [${platform.name}: ${platform.alternativeLabel}](${platform.alternativeHref})`,
			)
			.join("\n"),
		"The Mac downloads are for Apple Silicon (ARM64). Windows downloads are x64. Linux has x64 and ARM64 AppImages. These links resolve the latest published Mini release; the full game is not offered as a download here.",
		"## Creator and community",
		`[${siteIdentity.madeIn.label}](${siteIdentity.madeIn.href}).`,
		`Created by ${siteIdentity.author}.\n\n- [Discord](${siteIdentity.discord})\n- [YouTube](${siteIdentity.youtube})\n- [Contact support](${siteIdentity.contact})`,
		"## Legal pages",
		`- [License](${siteIdentity.origin}/legal/license): Application end user license agreement.\n- [Terms of Service](${siteIdentity.origin}/legal/terms): ${serakkiTerms.description}\n- [Privacy Policy](${siteIdentity.origin}/legal/privacy): ${serakkiPrivacyPolicy.description}`,
	].join("\n\n");
}

function readLlmsIndexFn(
	serakkiLicense: LegalDocumentContent,
	serakkiTerms: LegalDocumentContent,
	serakkiPrivacyPolicy: LegalDocumentContent,
) {
	return [
		"# Serakki",
		`> ${siteIdentity.description}`,
		`This file indexes the homepage's Markdown reference and native legal documents. ${homeProductFacts.experienceStatus} Desktop Editor MCP capabilities are separate from the browser previews.`,
		"## Product",
		`- [Serakki homepage reference](${siteIdentity.origin}/index.md): The full game, the original Serakki world, DLC, the Editor, Mini, community worlds, MCP and desktop downloads.`,
		"## Downloads",
		`${serakkiLicense.downloadNotice} [License · ${serakkiLicense.version}](${siteIdentity.origin}/legal/license).`,
		miniDownloadPlatforms
			.map(
				(platform) =>
					`- [Serakki Mini for ${platform.name}](${platform.href}): ${platform.format}.`,
			)
			.join("\n"),
		"## Optional",
		`- [Full homepage reference](${siteIdentity.origin}/llms-full.txt): The homepage's factual text; legal documents are linked separately.\n- [License](${siteIdentity.origin}/legal/license): Application end user license agreement, available as native HTML.\n- [Terms of Service](${siteIdentity.origin}/legal/terms): ${serakkiTerms.description} Available as native HTML.\n- [Privacy Policy](${siteIdentity.origin}/legal/privacy): ${serakkiPrivacyPolicy.description} Available as native HTML.`,
	].join("\n\n");
}
