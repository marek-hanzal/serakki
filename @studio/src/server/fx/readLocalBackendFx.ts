import { Effect } from "effect";
import { LocalBackend } from "~studio/server/service/LocalBackend";
import { LocalBackendKey } from "~studio/server/constant/LocalBackendKey";
export const readLocalBackendFx = Effect.sync((): LocalBackend | undefined =>
	Reflect.get(globalThis, LocalBackendKey),
);
