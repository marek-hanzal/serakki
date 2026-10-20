/** Exact codec binaries shared by Node and browser workers; AVIF uses the single-thread encoder. */
export const ImageCodecFiles = {
	png: "@jsquash/png/codec/pkg/squoosh_png_bg.wasm",
	webp: "@jsquash/webp/codec/dec/webp_dec.wasm",
	avif: "@jsquash/avif/codec/enc/avif_enc.wasm",
	avifDecode: "@jsquash/avif/codec/dec/avif_dec.wasm",
	resize: "@jsquash/resize/lib/resize/pkg/squoosh_resize_bg.wasm",
	jpeg: "@jsquash/jpeg/codec/enc/mozjpeg_enc.wasm",
};
export namespace ImageCodecFiles {
	export type Codec = keyof typeof ImageCodecFiles;
}
