# jSquash WebP decoder update

`webp-1.5.0-libwebp-1.6.0.tgz` preserves the public `@jsquash/webp` 1.5.0 package and replaces its decoder with the libwebp 1.6.0 decoder from [jSquash PR #114](https://github.com/jamsinclair/jSquash/pull/114). The published 1.5.0 decoder reports libwebp 1.1.0; upstream records the CVE-2023-4863 decoder fix in [libwebp 1.3.2 NEWS](https://github.com/webmproject/libwebp/blob/v1.6.0/NEWS).

The decoder JavaScript and WASM are a matched pair. Replacing only WASM is incompatible with the old generated JavaScript. The upstream prebuilt pair was copied, not rebuilt locally. A short JavaScript header marks this downstream replacement; codec behavior is unchanged from that pair.

Only `codec/dec/webp_dec.js` and `codec/dec/webp_dec.wasm` replace original files. The other 28 original files, including package identity, public wrapper, encoders, Apache-2.0 `LICENSE` and BSD `codec/LICENSE.codec.md`, remain byte-identical. The existing BSD text matches libwebp 1.6.0 `COPYING` apart from its final newline. Added `codec/PATENTS` preserves Google's libwebp patent grant; `codec/LICENSE.emscripten` preserves the Emscripten 4.0.16 MIT/NCSA license.

## Pinned inputs

- Original registry archive: <https://registry.npmjs.org/@jsquash/webp/-/webp-1.5.0.tgz>
- Original archive integrity: `sha512-KggLoj2MnRSfIqTeKe1EmbljTX2vuV7mh79k89PCL1pyqiDULcPM1L47twxXt0hkb68F70bXiL31MxsuoZtKFw==`
- Original archive SHA256: `b543cb1fc17e99c31e992a71d70da570d1bc1871ce3a88440df067e5b2e6ee9e`
- Decoder source/build commit: [`8edb981ff7e22f36e53515858531d86b3580b3d0`](https://github.com/ckellet/jSquash/commit/8edb981ff7e22f36e53515858531d86b3580b3d0), paths `packages/webp/codec/dec/webp_dec.{js,wasm}`.
- libwebp 1.6.0 source commit: [`4fa21912338357f89e4fd51cf2368325b59e9bd9`](https://github.com/webmproject/libwebp/commit/4fa21912338357f89e4fd51cf2368325b59e9bd9).
- Official libwebp source archive: <https://storage.googleapis.com/downloads.webmproject.org/releases/webp/libwebp-1.6.0.tar.gz>, SHA256 `e4ab7009bf0629fd11982d4c2aa83964cf244cffba7347ecd39019a9e38c4564`.
- Emscripten licenses: <https://github.com/emscripten-core/emscripten/blob/4.0.16/LICENSE>.

| File | SHA256 |
| --- | --- |
| Upstream decoder JS, before downstream header | `b796163f09554a91e358fe26188a2bd5c483fd3e617003ce7d3835392cff13a8` |
| Packaged `codec/dec/webp_dec.js` | `09cd5b5955b02157c256bc844e98c15f7ba0c8cd7873d1c3b42ac2b021157269` |
| `codec/dec/webp_dec.wasm` | `47a1577b4958790fa3524f0d11b89781a1bf5a8ccbcb3fd44f63b85202c33e23` |
| `codec/PATENTS` | `cc3273e0694ea5896145e0677699b53471b03ea43021ddc50e7923fbb9f5023c` |
| `codec/LICENSE.emscripten` | `620a78084fc7ca97c0b5dea9abf891f3ffcadfdbf305276f099c9c4e12fc1d86` |
| Local package archive | `08f6543fcb2c11251e783f0f525615ea0147af84e448525c54e21bd4a8c7bd82` |

Local archive integrity: `sha512-IFWoDJo+KvHHrJfj/2KRbD0YE+HgXSi4lFRaHJgplkKQH4BuigOokkZ5xfAiEY+EhbyNcASiK0D+2OsRRYMlDA==`.

## Reproduction

To rebuild the upstream decoder, use a separate checkout of the pinned jSquash commit above. Verify the official libwebp source archive SHA256, then extract it into `packages/webp/codec/node_modules/libwebp`, removing its top-level directory. From `packages/webp/codec`, invoke the upstream builder for the decoder target:

```sh
EMSDK_VERSION=4.0.16@sha256:69820cfa8dd489d1ddd13bb394b9b9a80b491fb6a3b44715622b5cba0e5f49fb \
  ../../../tools/build-cpp.sh emmake make dec/webp_dec.js
```

That pinned Emscripten image supports Linux amd64 and arm64. The build uses upstream C++ bindings and flags, disables codec threads, and targets only the scalar decoder. Verify `version() === 0x010600` and ordinary lossless RGBA decoding before accepting newly built outputs. The checked-in archive uses the upstream prebuilt outputs identified above; a local rebuild has not been claimed as byte-identical.

To reproduce this package archive, read the original registry tarball, verify its integrity, retain original members and metadata in their original order, replace only the decoder pair, and append `codec/PATENTS` then `codec/LICENSE.emscripten`. Added files use mode 0644 and mtime 0. Prefix the upstream decoder JS with:

```js
/* Serakki distribution: decoder regenerated upstream for libwebp 1.6.0 with Emscripten 4.0.16.
 * jSquash PR #114, commit 8edb981ff7e22f36e53515858531d86b3580b3d0. See vendor/jsquash-webp/README.md.
 */
```

Write a PAX tar stream and gzip it at level 9 with empty filename and mtime 0. `package-lock.json` pins the resulting local archive integrity. Installation needs neither upstream Git access nor a compiler.

## Verification

Clean installation of the local archive must retain `@jsquash/webp` version 1.5.0 while its decoder `version()` returns `0x010600`. The ordinary lossless 2×2 WebP fixture decodes to RGBA `[200,100,50,0,20,40,60,128,90,80,70,255,60,50,40,64]`, preserving invisible RGB. Worker interruption remains owned by the shared Serakki ImageProcessing lifecycle.
