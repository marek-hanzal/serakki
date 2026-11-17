import { fileURLToPath } from "node:url";
import { resolve } from "node:path";
import { match } from "ts-pattern";
import { Effect } from "effect";
import { loadNativeGameEngineFx } from "~/game-worker-shadow/fx/loadNativeGameEngineFx";

export const nativeBackend = match(process.env.SERAKKI_NATIVE_ENGINE_BINDING)
	.with(undefined, "rust", () => "rust" as const)
	.with("cpp", () => "cpp" as const)
	.otherwise(() => {
		throw new Error("SERAKKI_NATIVE_ENGINE_BINDING must be rust or cpp");
	});
export const nativeArtifact =
	process.env.SERAKKI_NATIVE_ENGINE_PATH === undefined
		? fileURLToPath(
				new URL(
					`../.out/engine-${nativeBackend}/native/serakki-engine.node`,
					import.meta.url,
				),
			)
		: resolve(process.env.SERAKKI_NATIVE_ENGINE_PATH);
export const nativeEngineFx = loadNativeGameEngineFx(nativeArtifact).pipe(
	Effect.flatMap((binding) =>
		binding.wireFormat !== (nativeBackend === "cpp" ? "serakki-binary-2" : undefined)
			? Effect.fail(
					new Error("Native addon wire format does not match the selected backend."),
				)
			: Effect.succeed(binding),
	),
);
