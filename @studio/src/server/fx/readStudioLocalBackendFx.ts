import { Effect } from "effect";
import type { StudioLocalBackend } from "~studio/server/service/StudioLocalBackend";
import { StudioLocalBackendBrand } from "~studio/server/constant/StudioLocalBackendBrand";
import { LocalBackendKey } from "~/server/constant/LocalBackendKey";
/** Another application's backend in the shared slot reads as absent. */
export const readStudioLocalBackendFx = Effect.sync((): StudioLocalBackend | undefined => {
	const local = Reflect.get(globalThis, LocalBackendKey);
	return local?.[StudioLocalBackendBrand] === true ? local : undefined;
});
