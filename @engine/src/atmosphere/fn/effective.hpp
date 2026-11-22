#pragma once

namespace neon {
class Config;
struct DefRef;
}

namespace serakki::space::runtime {
struct SpaceRuntime;
}

namespace serakki::atmosphere {

/*
 * Resolves which Atmosphere the Space uses for gameplay and as the source
 * of its next handoff. An override is effective as soon as the handoff
 * starts, even while the target is still blending in. With no override,
 * the Space's active definition supplies its Atmosphere.
 *
 * The result identifies the compiled definition in config by UID and
 * index. A Space without an override or a default yields an empty DefRef.
 */
[[nodiscard]] neon::DefRef effective(
    const serakki::space::runtime::SpaceRuntime &space, const neon::Config &config
) noexcept;

}
