// @vitest-environment jsdom
import { Effect, Layer } from "effect";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterAll, afterEach, beforeAll, expect, it, vi } from "vitest";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import type { GameDirectoryDescriptor } from "~/game-catalog/type/GameDirectoryDescriptor";
import { YourGamesList } from "~/game-selector/ui/YourGamesList";
import type { ProjectCandidateSchema } from "~/project-authoring/schema/ProjectCandidateSchema";
import type { MediaUrl } from "~/resource-delivery/type/MediaUrl";
import { TranslationTestProvider } from "~test/support/TranslationTestProvider";

Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);
beforeAll(() => Effect.runSync(RendererRuntime.installFx(Layer.empty)));
afterAll(() => RendererRuntime.dispose());
const roots: Array<ReturnType<typeof createRoot>> = [];
afterEach(async () => {
	await act(async () => {
		for (const root of roots.splice(0)) root.unmount();
	});
	document.body.replaceChildren();
});
const game: GameDirectoryDescriptor = {
	packageId: "game",
	contentHash: "a".repeat(64),
	title: "Game",
	runtime: "mini",
	version: "1.0",
	serakki: "1",
	projectRevision: 0,
	source: "bundled",
};
const project = {
	type: "valid",
	ownership: "managed",
	project: {
		projectId: "project",
		title: "Project",
		version: {
			major: 1,
			minor: 0,
		},
		createdAtMs: 1,
		updatedAtMs: 1,
	},
} satisfies ProjectCandidateSchema.Type;
const mountFn = () => {
	const host = document.createElement("div");
	document.body.append(host);
	const root = createRoot(host);
	roots.push(root);
	return {
		host,
		root,
		renderFn: async (
			iconUrl: MediaUrl | undefined,
			pending = false,
			collection: "games" | "projects" = "games",
		) =>
			act(async () =>
				root.render(
					<TranslationTestProvider>
						<YourGamesList
							collection={collection}
							actionCards={null}
							blocked={false}
							openingProjectId={pending ? "project" : undefined}
							projects={[
								{
									...project,
									iconUrl: typeof iconUrl === "string" ? iconUrl : undefined,
								},
							]}
							state={{
								type: "ready",
								games: [
									{
										...game,
										iconUrl,
									},
								],
							}}
							importCard={null}
							navigation={{
								gameHrefFn: () => "https://game.test",
								projectHrefFn: () => "https://studio.test",
							}}
						/>
					</TranslationTestProvider>,
				),
			),
	};
};
const readImageFn = (host: HTMLElement) => {
	const image = host.querySelector("img");
	if (image === null) throw new Error("Expected catalog icon.");
	return image;
};

it("retains a failed catalog icon across equivalent descriptors and retries a new media identity", async () => {
	const consumeFn = vi.fn();
	const icon: MediaUrl = {
		key: "premium/game/icon/v1",
		useFx: (consumeFx) =>
			Effect.sync(consumeFn).pipe(Effect.andThen(consumeFx("https://cdn.test/icon-v1.avif"))),
	};
	const { host, renderFn } = mountFn();
	await renderFn(icon);
	await act(async () => readImageFn(host).dispatchEvent(new Event("error")));
	expect(host.querySelector("img")).toBeNull();
	expect(consumeFn).toHaveBeenCalledOnce();
	await renderFn({
		...icon,
	});
	expect(host.querySelector("img")).toBeNull();
	expect(consumeFn).toHaveBeenCalledOnce();
	await renderFn({
		key: "premium/game/icon/v2",
		useFx: (consumeFx) => consumeFx("https://cdn.test/icon-v2.avif"),
	});
	expect(readImageFn(host).getAttribute("src")).toBe("https://cdn.test/icon-v2.avif");
});

it.each([
	"games",
	"projects",
] as const)(
	"retires native icon callbacks on replacement and pending/unmount in %s",
	async (collection) => {
		const { host, root, renderFn } = mountFn();
		await renderFn("/old.avif", false, collection);
		const old = readImageFn(host);
		await renderFn("/current.avif", false, collection);
		const current = readImageFn(host);
		await act(async () => old.dispatchEvent(new Event("error")));
		expect(readImageFn(host)).toBe(current);
		await act(async () => current.dispatchEvent(new Event("error")));
		expect(host.querySelector("img")).toBeNull();
		await renderFn("/current.avif", collection === "projects", collection);
		await renderFn("/current.avif", false, collection);
		expect(host.querySelector("img")).toBeNull();
		await renderFn("/replacement.avif", false, collection);
		expect(readImageFn(host).getAttribute("src")).toBe("/replacement.avif");
		const retired = readImageFn(host);
		if (collection === "projects") {
			await renderFn("/replacement.avif", true, collection);
			await act(async () => retired.dispatchEvent(new Event("error")));
			await renderFn("/replacement.avif", false, collection);
			expect(readImageFn(host).getAttribute("src")).toBe("/replacement.avif");
		}
		await act(async () => root.unmount());
		roots.splice(roots.indexOf(root), 1);
		await act(async () => retired.dispatchEvent(new Event("error")));
		expect(host.childNodes).toHaveLength(0);
	},
);
