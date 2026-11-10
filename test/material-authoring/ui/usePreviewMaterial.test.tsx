// @vitest-environment jsdom
import { Effect } from "effect";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { beforeEach, expect, it, vi } from "vitest";
import type { MaterialSchema } from "~/artwork-material/schema/MaterialSchema";
import type { ArtworkMaterial } from "~/artwork-material/type/ArtworkMaterial";
import type { MediaUrl } from "~/resource-delivery/type/MediaUrl";
import type { MaterialBake } from "~/artwork-material/type/MaterialBake";
import type { ApplicationLogRecordSchema } from "~/application-diagnostics/schema/ApplicationLogRecordSchema";
import { ApplicationDiagnostics } from "~/application-diagnostics/service/ApplicationDiagnostics";
import { ImageProcessingError } from "~/image-processing/error/ImageProcessingError";
import { usePreviewMaterial } from "~/material-authoring/ui/usePreviewMaterial";

let canonical: MaterialSchema.Type;
let revision = 1;
const urls = new Map<string, MediaUrl>();
const bakes: MaterialSchema.Type[] = [];
const logs: ApplicationLogRecordSchema.Type[] = [];
let bakeFx: Effect.Effect<MaterialBake, unknown> | undefined;
const geometry = {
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
vi.mock("~/authoring-session/ui/useStudioProject", () => ({
	useStudioProject: () => ({
		config: {
			materials: [
				canonical,
			],
		},
		projectId: "preview-project",
	}),
}));
vi.mock("~/authoring-session/ui/useResourceUrl", () => ({
	useResourceUrl: (uid: string | undefined, body = "original") => {
		if (uid === undefined) return undefined;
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
	},
}));
vi.mock("~/application-runtime/service/RendererRuntime", () => ({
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
vi.mock("~/image-processing/fx/withBrowserImageProcessingFx", () => ({
	withBrowserImageProcessingFx: (effect: Effect.Effect<unknown>) => effect,
}));
vi.mock("~/artwork-material/fx/bakeArtworkMaterialFx", () => ({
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
	revision = 1;
});

it("reuses accepted textures through uniform edits and adopts Save after a pixel draft without another bake", async () => {
	vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
	vi.useFakeTimers();
	canonical = {
		uid: "material",
		title: "Tree",
		artworkUid: "tree",
		roughness: {
			factor: 0.2,
			artworkUid: "roughness",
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
		expect(result?.mask).toBe(urls.get("1:material.material.mask:original"));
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
			artworkUid: "another-tree",
		};
		await renderFn();
		expect(result).toBeUndefined();
		await settleFn();
		expect(bakes).toHaveLength(1);
		expect(result?.definition.artworkUid).toBe("another-tree");
		draft = {
			...draft,
			normal: {
				artworkUid: "tree-normal",
				strength: 1,
				influence: 1,
			},
		};
		await renderFn();
		expect(result?.normal).toBe(urls.get("1:tree-normal:pack"));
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
		expect(result?.mask).toBe(urls.get("2:material.material.mask:original"));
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
		uid: "material",
		title: "Tree",
		artworkUid: "tree",
		baked: geometry,
	};
	let draft = {
		...canonical,
		artworkUid: "broken",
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
			artworkUid: "pending",
		};
		await renderFn();
		await settleFn();
		bakeFx = undefined;
		draft = {
			...canonical,
			artworkUid: "healthy",
		};
		await renderFn();
		await settleFn();
		expect(result?.material?.definition.artworkUid).toBe("healthy");
		expect(result?.error).toBeUndefined();
		expect(logs).toHaveLength(1);
		bakeFx = Effect.never.pipe(Effect.ensuring(Effect.die(new Error("Worker cleanup failed"))));
		draft = {
			...canonical,
			artworkUid: "closing",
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
