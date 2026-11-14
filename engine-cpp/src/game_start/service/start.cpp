#include "game_start/service/start.hpp"

#include "game_config/service/read_prepared.hpp"
#include "space/service/instance_id.hpp"
#include "space/service/reset_space.hpp"

namespace serakki {
RuntimeState from_config(const GameConfig &config, const std::shared_ptr<RuntimeMemory> &memory,
                         std::shared_ptr<SymbolTable> symbols) {
    RuntimeState state(memory, std::move(symbols));
    state.time = read_prepared(config.start().time, config);
    state.current_space =
        IdentityText(config.symbols().text(config.start().current_space_instance), memory);
    state.current_playlist_uid = config.default_playlist_uid();
    return state;
}

void start_game(RuntimeDraft &draft, const GameConfig &config, RuntimeIdentity &identity) {
    if (draft.state.item_count() != 0 || draft.state.spaces.size() != 0) {
        throw EngineError::domain(DomainTag::runtime_not_empty,
                                  {{"itemCount", draft.state.item_count()}},
                                  "The Game runtime is already initialized.");
    }
    draft.state.current_space =
        IdentityText(config.symbols().text(config.start().current_space_instance), draft.memory());
    draft.touch();
    for (const auto space_uid : read_prepared(config.start().initial_space_uids, config)) {
        const auto space = make_instance_id(space_uid, {}, config, draft.memory());
        auto reset = reset_space(draft, space, space_uid, {}, config, identity);
        if (!reset)
            throw outcome_error(std::move(reset.error()), config, draft.memory());
        draft.facts.insert(draft.facts.end(), std::make_move_iterator(reset->begin()),
                           std::make_move_iterator(reset->end()));
    }
}
} // namespace serakki
