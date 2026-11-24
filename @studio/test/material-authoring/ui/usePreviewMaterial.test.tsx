// long-file: 305 lines; two usePreviewMaterial scenarios, texture reuse and bake failure, sharing one set of project, resource-URL, runtime and baker mocks with their recorded bakes and logs.
// @vitest-environment jsdom
import { Effect } from "effect";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { beforeEach, expect, it, vi } from "vitest";
import type { MaterialSchema } from "~/artwork-material/schema/MaterialSchema";
import type { ArtworkMaterial } from "~/artwork-material/type/ArtworkMaterial";
import type { MediaUrl } from "~/resource-delivery/type/MediaUrl";
import type { MaterialBake } from "~/artwork-material/type/MaterialBake";
import type { ApplicationLogRecordSchema } from "~/diagnostics/schema/ApplicationLogRecordSchema";
import { ApplicationDiagnostics } from "~/diagnostics/service/ApplicationDiagnostics";
import { ImageProcessingError } from "~studio/image-processing/error/ImageProcessingError";
import { usePreviewMaterial } from "~studio/material-authoring/ui/usePreviewMaterial";
const Uids = {
	material: 6023,
	tree: 6024,
	roughness: 6004,
	anotherTree: 6025,
	treeNormal: 6026,
	broken: 6027,
	pending: 6028,
	healthy: 6029,
	closing: 6030,
};

let canonical: MaterialSchema.Type;
let revision = 1;
const urls = new Map<string, MediaUrl>();
const bakes: MaterialSchema.Type[] = [];
const logs: ApplicationLogRecordSchema.Type[] = [];
let bakeFx: Effect.Effect<MaterialBake, unknown> | undefined;
const geometry = {
	resources: {
		mask: 7001,
	},
	alphaBounds: {
		left: 0.1,
		top: 0.2,
		right: 0.8,
		bottom: 0.9,
	},
	mask: {
		width: 4,
		height: 4,
		padding: 3,
	},
};
vi.mock("~studio/authoring-session/ui/useStudioProject", () => ({
	useStudioProject: () => ({
		config: {
			materials: [
				canonical,
			],
		},
		projectId: "preview-project",
	}),
}));
const readUrlFn = (uid: number, body: string) => {
	const key = `${revision}:${uid}:${body}`;
	let url = urls.get(key);
	if (url === undefined) {
		url = {
			key,
			useFx: (consumeFx) => consumeFx(`https://example.invalid/${key}`),
		};
		urls.set(key, url);
	}
	return url;
};
// Like the store-backed hook, an unchanged selection keeps its Map identity.
const selections = new Map<string, ReadonlyMap<number, MediaUrl>>();
vi.mock("~studio/authoring-session/ui/useResourceUrls", () => ({
	useResourceUrls: (uids: readonly number[], body = "original") => {
		const key = `${revision}:${body}:${uids.join(",")}`;
		let selection = selections.get(key);
		if (selection === undefined) {
			selection = new Map(
				uids.map((uid) => [
					uid,
					readUrlFn(uid, body),
				]),
			);
			selections.set(key, selection);
		}
		return selection;
	},
}));
vi.mock("~/renderer/service/RendererRuntime", () => ({
	RendererRuntime: {
		runPromiseExit: Effect.runPromiseExit,
		runSyncExit: (effect: Effect.Effect<unknown, unknown, ApplicationDiagnostics>) =>
			Effect.runSyncExit(
				effect.pipe(
					Effect.provideService(ApplicationDiagnostics, {
						writeApplicationLogFx: (record) =>
							Effect.sync(() => {
								logs.push(record);
							}),
						writeDiagnosticRecordFx: () => Effect.void,
					}),
				),
			),
	},
}));
vi.mock("~studio/image-processing/fx/withBrowserImageProcessingFx", () => ({
	withBrowserImageProcessingFx: (effect: Effect.Effect<unknown>) => effect,
}));
vi.mock("~studio/artwork-material/fx/bakeArtworkMaterialFx", () => ({
	bakeArtworkMaterialFx: ({ material }: { readonly material: MaterialSchema.Type }) => {
		bakes.push(material);
		return (
			bakeFx ??
			Effect.succeed({
				data: geometry,
				textures: {},
			})
		);
	},
}));

beforeEach(() => {
	bakeFx = undefined;
	bakes.length = 0;
	logs.length = 0;
	urls.clear();
	selections.clear();
	revision = 1;
});

it("reuses accepted textures through uniform edits and adopts Save after a pixel draft without another bake", async () => {
	vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
	vi.useFakeTimers();
	canonical = {
		uid: Uids.material,
		title: "Tree",
		artworkUid: Uids.tree,
		roughness: {
			factor: 0.2,
			artworkUid: Uids.roughness,
		},
		baked: geometry,
	};
	let draft = canonical;
	let result: ArtworkMaterial | undefined;
	const Probe = () => {
		result = usePreviewMaterial(draft, true).material;
		return null;
	};
	const host = document.createElement("div");
	const root = createRoot(host);
	const renderFn = () =>
		act(async () => {
			root.render(<Probe />);
		});
	const settleFn = () =>
		act(async () => {
			await vi.advanceTimersByTimeAsync(250);
		});
	try {
		await renderFn();
		expect(result?.mask).toBe(urls.get(`1:${geometry.resources.mask}:original`));
		await settleFn();
		expect(bakes).toHaveLength(0);
		draft = {
			...draft,
			roughness: {
				...draft.roughness,
				factor: 0.7,
			},
		};
		await renderFn();
		await settleFn();
		expect(result?.definition.roughness?.factor).toBe(0.7);
		expect(result?.definition.baked).toBe(canonical.baked);
		expect(bakes).toHaveLength(0);
		draft = {
			...draft,
			artworkUid: Uids.anotherTree,
		};
		await renderFn();
		expect(result).toBeUndefined();
		await settleFn();
		expect(bakes).toHaveLength(1);
		expect(result?.definition.artworkUid).toBe(Uids.anotherTree);
		draft = {
			...draft,
			normal: {
				artworkUid: Uids.treeNormal,
				strength: 1,
				influence: 1,
			},
		};
		await renderFn();
		expect(result?.normal).toBe(urls.get(`1:${Uids.treeNormal}:pack`));
		await settleFn();
		expect(bakes).toHaveLength(1);
		canonical = {
			...draft,
			baked: {
				...geometry,
				mask: {
					width: 8,
					height: 8,
					padding: 3,
				},
			},
		};
		revision++;
		await renderFn();
		await settleFn();
		expect(result?.definition.baked).toBe(canonical.baked);
		expect(result?.mask).toBe(urls.get(`2:${geometry.resources.mask}:original`));
		expect(bakes).toHaveLength(1);
	} finally {
		await act(async () => root.unmount());
		vi.useRealTimers();
		vi.unstubAllGlobals();
	}
});

it("surfaces current bake failures, clears obsolete errors and records failed cleanup without treating cancellation as a failure", async () => {
	vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
	vi.useFakeTimers();
	canonical = {
		uid: Uids.material,
		title: "Tree",
		artworkUid: Uids.tree,
		baked: geometry,
	};
	let draft = {
		...canonical,
		artworkUid: Uids.broken,
	};
	let result: usePreviewMaterial.Output | undefined;
	const Probe = () => {
		result = usePreviewMaterial(draft, true);
		return null;
	};
	const root = createRoot(document.createElement("div"));
	const renderFn = () =>
		act(async () => {
			root.render(<Probe />);
		});
	const settleFn = () =>
		act(async () => {
			await vi.advanceTimersByTimeAsync(250);
		});
	let unmounted = false;
	try {
		bakeFx = Effect.fail(
			new ImageProcessingError({
				message: "Artwork could not be decoded.",
				cause: new Error("Invalid AVIF payload"),
			}),
		);
		await renderFn();
		expect(result?.error).toBeUndefined();
		await settleFn();
		expect(result?.material).toBeUndefined();
		expect(result?.error).toContain("Artwork could not be decoded.");
		expect(logs).toHaveLength(1);
		expect(logs[0]?.body).toContain("preview-project");
		expect(logs[0]?.body).toContain("Invalid AVIF payload");
		draft = canonical;
		await renderFn();
		expect(result?.error).toBeUndefined();
		expect(result?.material?.definition.baked).toBe(geometry);
		bakeFx = Effect.never;
		draft = {
			...canonical,
			artworkUid: Uids.pending,
		};
		await renderFn();
		await settleFn();
		bakeFx = undefined;
		draft = {
			...canonical,
			artworkUid: Uids.healthy,
		};
		await renderFn();
		await settleFn();
		expect(result?.material?.definition.artworkUid).toBe(Uids.healthy);
		expect(result?.error).toBeUndefined();
		expect(logs).toHaveLength(1);
		bakeFx = Effect.never.pipe(Effect.ensuring(Effect.die(new Error("Worker cleanup failed"))));
		draft = {
			...canonical,
			artworkUid: Uids.closing,
		};
		await renderFn();
		await settleFn();
		await act(async () => {
			root.unmount();
			unmounted = true;
			await vi.advanceTimersByTimeAsync(0);
		});
		expect(logs).toHaveLength(2);
		expect(logs[1]?.body).toContain("Worker cleanup failed");
	} finally {
		if (!unmounted) await act(async () => root.unmount());
		vi.useRealTimers();
		vi.unstubAllGlobals();
	}
});
