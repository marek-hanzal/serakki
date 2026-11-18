FROM ghcr.io/jdx/mise:2026.11.4@sha256:085be191bbe51dbe93894681b7f29f6c014ae267e7a365c0b8b6a2fdd882ac63 AS mise
# Wine 10.0 avoids Wine 11.0's QEMU uninstaller crash on Apple Silicon (Wine bug 58084).
FROM electronuserland/builder:22-wine-03.25@sha256:8bb6fa0f99a00a5b845521910508958ebbb682b59221f0aa4b82102c22174164 AS base

# Remove dev tools and upstream Node/Yarn; APT retains Wine runtime dependencies.
# Git/LFS removal hooks fail under QEMU, so keep their small dependency set.
FROM base AS packaging-system
# Node 26 needs libatomic even after the compiler packages are removed.
RUN apt-mark manual libatomic1 \
    && apt-get purge -y --auto-remove \
        build-essential gcc-multilib g++-multilib qtbase5-dev autoconf \
        libssl-dev libsecret-1-dev rpm ssh powershell \
    && rm -rf /root/.wine /usr/local /yarn /usr/bin/yarn \
    && wine --version

FROM base AS tools
COPY --from=mise /usr/local/bin/mise /usr/local/bin/mise
WORKDIR /project
ENV MISE_NO_HOOKS=1 MISE_TRUSTED_CONFIG_PATHS=/project
COPY mise.toml ./
RUN mise install node npm argc \
    && mkdir -p /opt/serakki/bin \
    && cp -L "$(mise which node)" /opt/serakki/bin/node \
    && cp -L "$(mise which argc)" /opt/serakki/bin/argc \
    && cp -a "$(mise where npm)" /opt/serakki/npm
ENV PATH="/opt/serakki/bin:/opt/serakki/npm/package/bin:${PATH}"

# Only root dependency edges change; npm keeps every transitive version and patch
# from the repository lock. Normalized app metadata reuses this layer across releases.
FROM tools AS manifests
COPY package.json package-lock.json ./
RUN node --input-type=module <<'NODE'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';

const manifest = JSON.parse(readFileSync('package.json', 'utf8'));
const lock = JSON.parse(readFileSync('package-lock.json', 'utf8'));
const packages = new Set([
    'electron-builder', 'tsx', 'typescript', '@typescript/native', 'vite',
    '@effect/platform-node', '@tanstack/router-generator',
    'effect', 'ts-pattern', 'zod',
    'unified', 'remark-parse', 'remark-gfm',
    'fflate', '@resvg/resvg-wasm', '@sqlite.org/sqlite-wasm', 'koffi',
    ...Object.keys(manifest.dependencies).filter((name) => name.startsWith('@jsquash/')),
]);
manifest.name = 'serakki-builder';
manifest.version = '0.0.0';
delete manifest.scripts;
for (const field of ['dependencies', 'devDependencies']) {
    manifest[field] = Object.fromEntries(
        Object.entries(manifest[field]).filter(([name]) => packages.has(name)),
    );
    lock.packages[''][field] = manifest[field];
}
lock.packages[''].name = manifest.name;
lock.packages[''].version = manifest.version;
delete lock.name;
delete lock.version;
delete lock.packages[''].hasInstallScript;
mkdirSync('/opt/dependencies', { recursive: true });
writeFileSync('/opt/dependencies/package.json', JSON.stringify(manifest));
writeFileSync('/opt/dependencies/package-lock.json', JSON.stringify(lock));
NODE

FROM tools AS dependencies
COPY --from=manifests /opt/dependencies/ ./
COPY patches/ patches/
COPY vendor/ vendor/
RUN --mount=type=cache,target=/root/.npm npm ci --ignore-scripts --no-audit --no-fund

FROM dependencies AS wasm-dependencies
COPY Argcfile.sh ./
COPY engine/build-*.sh engine/dependencies.json engine/
RUN SERAKKI_MISE_ACTIVE=1 bash -c 'source Argcfile.sh; engine-wasm-setup'

# Flatten after pruning: deleting files in a child layer would retain their original bytes.
FROM scratch
COPY --from=packaging-system / /
WORKDIR /project
ENV PATH="/project/node_modules/.bin:/opt/serakki/bin:/opt/serakki/npm/package/bin:/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin" \
    LANG=C.UTF-8 LC_ALL=C.UTF-8 WINEDEBUG=-all,err+all \
    WINEDLLOVERRIDES=winemenubuilder.exe=d \
    SERAKKI_MISE_ACTIVE=1 CSC_IDENTITY_AUTO_DISCOVERY=false USE_SYSTEM_WINE=true
CMD ["/bin/bash"]
COPY --from=tools /opt/serakki/ /opt/serakki/
COPY --from=dependencies /project/node_modules/ node_modules/
COPY --from=wasm-dependencies /project/.out/engine/dependencies/wasm-sdk34-linux_x64/ .out/engine/dependencies/wasm-sdk34-linux_x64/
# Packaging reads the original app metadata, including its pinned Electron version.
COPY package.json package-lock.json ./
COPY Argcfile.sh electron-builder.yml tsconfig.json ./
COPY electron/builder/beforeBuild.mjs electron/builder/afterPack.mjs electron/builder/
COPY electron/resources/ electron/resources/
COPY src/ src/
COPY engine/src/ engine/src/
COPY engine/vendor/ engine/vendor/
COPY engine/wasm/ engine/wasm/
COPY engine/build-*.sh engine/dependencies.json engine/
COPY shared/ shared/
COPY .out/desktop/build/ .out/desktop/build/
COPY .out/desktop/legal/ .out/desktop/legal/
COPY .out/desktop/game/ .out/desktop/game/
COPY .out/desktop/steam/ .out/desktop/steam/
COPY .out/desktop/engine/win32_x64/ .out/desktop/engine/win32_x64/
COPY .output/ .output/
