#include "atmosphere/service/runtime.hpp"

#include "game_config/schema/game_config.hpp"
#include "game_runtime/error/engine_error.hpp"

#include <cmath>

namespace serakki {
void transition_atmosphere(RuntimeDraft &draft, RuntimeId space, Symbol atmosphere_uid,
                           double duration, const GameConfig &config) {
    const auto failure = [&](std::string_view reason) {
        return EngineError::domain(
            DomainTag::atmosphere_transition,
            {{"space", space}, {"atmosphereUid", (atmosphere_uid).value}, {"reason", reason}},
            "Atmosphere transition cannot resolve its context.");
    };
    if (!config.atmosphere(atmosphere_uid))
        throw failure("missing-atmosphere");
    const auto space_uid = draft.state.space_definition(space);
    if (!space_uid.present())
        throw failure("missing-space");
    const auto *current = draft.state.atmosphere(space);
    const auto *definition = config.space(space_uid);
    const auto previous = current != nullptr      ? current->atmosphere_uid
                          : definition != nullptr ? definition->atmosphere_uid
                                                  : Symbol{};
    if (!previous.present())
        throw failure("missing-atmosphere");
    if (previous == atmosphere_uid)
        return;
    if (!std::isfinite(duration) || duration < 0 || duration > 1440) {
        throw EngineError(ErrorCode::invalid_runtime, "Atmosphere duration is invalid.");
    }
    RuntimeAtmosphere next{space, atmosphere_uid, duration != 0 ? previous : Symbol{}, duration, 0};
    for (std::size_t index = 0; index < draft.state.atmospheres.size(); ++index) {
        if (draft.state.atmospheres.at(index).space == space) {
            next.space = draft.state.atmospheres.at(index).space;
            draft.state.atmospheres.set(index, next);
            draft.state.has_atmosphere_overrides = true;
            draft.touch();
            return;
        }
    }
    for (std::size_t index = 0; index < draft.state.spaces.size(); ++index) {
        if (draft.state.spaces.at(index).id == space)
            next.space = draft.state.spaces.at(index).id;
    }
    auto position = draft.state.atmospheres.size();
    draft.state.atmospheres.push_back(next);
    // JS Number record keys below UINT32_MAX enumerate before ordinary keys.
    if (space < UINT32_MAX) {
        while (position > 0) {
            const auto previous_entry = draft.state.atmospheres.at(position - 1);
            if (previous_entry.space < UINT32_MAX && previous_entry.space < space)
                break;
            draft.state.atmospheres.set(position, previous_entry);
            --position;
        }
        draft.state.atmospheres.set(position, next);
    }
    draft.state.has_atmosphere_overrides = true;
    draft.touch();
}

void advance_atmospheres(RuntimeDraft &draft, const RuntimeState &step_start) {
    for (std::size_t index = 0; index < draft.state.atmospheres.size(); ++index) {
        auto atmosphere = draft.state.atmospheres.at(index);
        if (!atmosphere.from_atmosphere_uid.present() ||
            !step_start.space_definition(atmosphere.space).present())
            continue;
        if (!std::isfinite(atmosphere.duration) || !std::isfinite(atmosphere.elapsed) ||
            atmosphere.duration <= 0 || atmosphere.duration > 1440 || atmosphere.elapsed < 0 ||
            atmosphere.elapsed >= atmosphere.duration) {
            throw EngineError(ErrorCode::invalid_runtime,
                              "Atmosphere transition state is invalid.");
        }
        const auto scaled = (atmosphere.elapsed + 0.0375) * 10000.0;
        const auto lower = std::floor(scaled);
        const auto elapsed = (scaled - lower < 0.5 ? lower : lower + 1) / 10000.0;
        if (elapsed >= atmosphere.duration)
            atmosphere.from_atmosphere_uid = {};
        else
            atmosphere.elapsed = elapsed;
        draft.state.atmospheres.set(index, atmosphere);
        draft.touch();
    }
}
} // namespace serakki
