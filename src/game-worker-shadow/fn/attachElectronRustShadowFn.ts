import { SerakkiElectronApi } from "~electron/contract/SerakkiElectronApi";
import { RustShadowPortMessage } from "~/game-worker-shadow/constant/RustShadowPortMessage";

export const attachElectronRustShadowFn = (worker: Worker) => {
	if (!window.serakki?.rustShadowAvailable) return;
	const replay = new MessageChannel();
	const lifetime = new MessageChannel();
	try {
		// Only setup crosses preload and main. The Worker keeps the other replay endpoint.
		window.postMessage(SerakkiElectronApi.channels.rustShadowConnect, window.location.origin, [
			replay.port2,
			lifetime.port2,
		]);
		worker.postMessage(RustShadowPortMessage, [
			replay.port1,
			lifetime.port1,
		]);
	} catch {
		replay.port1.close();
		replay.port2.close();
		lifetime.port1.close();
		lifetime.port2.close();
	}
};
