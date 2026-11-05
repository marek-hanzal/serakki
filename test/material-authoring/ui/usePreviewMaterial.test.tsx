// @vitest-environment jsdom
import { Effect } from "effect";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import type { MaterialSchema } from "~/artwork-material/schema/MaterialSchema";
import type { ArtworkMaterial } from "~/artwork-material/type/ArtworkMaterial";
import type { MediaUrl } from "~/resource-delivery/type/MediaUrl";
import { usePreviewMaterial } from "~/material-authoring/ui/usePreviewMaterial";

let canonical: MaterialSchema.Type;
let revision = 1;
const urls = new Map<string, MediaUrl>();
const bakes: MaterialSchema.Type[] = [];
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
	},
}));
vi.mock("~/image-processing/fx/withBrowserImageProcessingFx", () => ({
	withBrowserImageProcessingFx: (effect: Effect.Effect<unknown>) => effect,
}));
vi.mock("~/artwork-material/fx/bakeArtworkMaterialFx", () => ({
	bakeArtworkMaterialFx: ({ material }: { readonly material: MaterialSchema.Type }) => {
		bakes.push(material);
		return Effect.succeed({
			data: geometry,
			textures: {},
		});
	},
}));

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
		result = usePreviewMaterial(draft, true);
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
		expect(result?.shadow).toBe(urls.get("1:material.material.shadow:original"));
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
		expect(result?.shadow).toBe(urls.get("2:material.material.shadow:original"));
		expect(bakes).toHaveLength(1);
	} finally {
		await act(async () => root.unmount());
		vi.useRealTimers();
		vi.unstubAllGlobals();
	}
});
