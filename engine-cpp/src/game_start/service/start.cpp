#include "game_start/service/start.hpp"
#include "game_config/service/read_prepared.hpp"
#include "space/service/resolve_space_instance.hpp"

namespace serakki {
RuntimeState from_config(std::shared_ptr<const GameConfig> config,
                         const std::shared_ptr<RuntimeMemory> &memory) {
    RuntimeState state(memory, std::move(config));
    state.time = read_prepared(state.config().start().time, state.config());
    state.current_playlist_uid = state.config().default_playlist_uid();
    return state;
}
void start_game(RuntimeDraft &draft, const GameConfig &config, RuntimeIdAllocator &identity) {
    if (draft.state.current_space || draft.state.item_count() || draft.state.spaces.size())
        throw EngineError::domain(DomainTag::runtime_not_empty,
                                  {{"itemCount", draft.state.item_count()}},
                                  "The Game runtime is already initialized.");
    for (const auto uid : read_prepared(config.start().initial_space_uids, config)) {
        auto resolved = resolve_space_instance(draft, uid, 0, config, identity);
        if (!resolved)
            throw outcome_error(std::move(resolved.error()), config, draft.memory());
        if (!*resolved)
            throw std::logic_error("Initial global Space must resolve.");
        auto &facts = (*resolved)->facts;
        draft.facts.insert(draft.facts.end(), std::make_move_iterator(facts.begin()),
                           std::make_move_iterator(facts.end()));
    }
    const auto *home = draft.state.find_space(0, config.start().current_space_uid);
    if (!home)
        throw std::logic_error("Admitted initial Spaces must contain current Space.");
    draft.state.current_space = home->id;
    draft.touch();
}
} // namespace serakki
