import { Effect } from "effect";
import type { LocalBackend } from "~/server/service/LocalBackend";
import { LocalBackendKey } from "~/server/constant/LocalBackendKey";
/** Each Electron main installs its application's backend in the one process slot. */
export const installLocalBackendFx = <Event>(backend: LocalBackend<Event>) =>
	Effect.sync(() => {
		Reflect.set(globalThis, LocalBackendKey, backend);
		return () => {
			if (Reflect.get(globalThis, LocalBackendKey) === backend)
				Reflect.deleteProperty(globalThis, LocalBackendKey);
		};
	});
