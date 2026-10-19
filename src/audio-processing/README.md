# Audio processing

This domain owns CPU processing of decoded 48 kHz mono/stereo PCM. Native container/codec decoding and Editor import admission belong to `audio-authoring` and `resource-authoring`; repository writes and resource identity remain with their existing owners.

- [`AudioProcessing`](service/AudioProcessing.ts) accepts planar PCM and optional validated canonical Ogg/Opus bytes. [`readAudioTrimFn`](fn/readAudioTrimFn.ts) removes only edge silence lasting at least 100 ms below -50 dB, retaining 20 ms at each cut. Internal pauses and completely silent files preserve their duration.
- [`processAudioFx`](fx/processAudioFx.ts) preserves original canonical bytes when no trim is needed. Otherwise `@audio/encode-opus` supplies libopus WASM plus Ogg muxing: 48 kHz, mono/stereo, 128 kbps, audio application, complexity 10. No source format decoding happens in the worker.
- [`withBrowserAudioProcessingFx`](fx/withBrowserAudioProcessingFx.ts) creates one lazy Effect RPC worker per batch, used in both web and Electron renderers. Caller-owned buffers are copied before transfer. A local Blob module imports the emitted worker from the asset CDN. The shared [`createWorkerFailurePlatformFx`](../worker-rpc/fx/createWorkerFailurePlatformFx.ts) reports early transport failure to this owner; startup/transport failures become typed failures, and batch settlement physically terminates the worker before RPC scope cleanup, including interruption while synchronous WASM is busy.

This changes preparation of newly imported audio only. Existing stored resources, playback, MCP, and filesystem transaction ownership do not belong to this domain.
