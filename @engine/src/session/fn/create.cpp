#include "session/fn/create.hpp"

#include "flat-map/schema/entry.hpp"
#include "space/schema/inventory_list.hpp"

#include "board-location/schema/location.hpp"
#include "checkpoint/schema/checkpoint.hpp"
#include "clock/schema/clock.hpp"
#include "condition/schema/catalog.hpp"
#include "condition/schema/group.hpp"
#include "condition/schema/scratch.hpp"
#include "config/schema/config.hpp"
#include "error/fn/make.hpp"
#include "error/schema/wire_error_code.hpp"
#include "group/schema/catalog.hpp"
#include "item/schema/catalog.hpp"
#include "item/schema/definition.hpp"
#include "job-runtime/schema/job_runtime.hpp"
#include "playlist/schema/catalog.hpp"
#include "population/schema/population.hpp"
#include "presentation-fact/constant/limit.hpp"
#include "presentation-fact/schema/fact.hpp"
#include "presentation/schema/state.hpp"
#include "random/schema/state.hpp"
#include "session/fn/restore.hpp"
#include "session/schema/header.hpp"
#include "session/schema/session.hpp"
#include "skb3-construct/fn/read.hpp"
#include "skb3-construct/schema/request.hpp"
#include "slot/schema/live_count.hpp"
#include "space-address/schema/entry.hpp"
#include "space-runtime/schema/atmosphere_override.hpp"
#include "space-runtime/schema/space_runtime.hpp"
#include "start/schema/definition.hpp"
#include "timing-wheel/schema/locator.hpp"
#include "undo/schema/counter_snapshot.hpp"
#include "undo/schema/entry.hpp"
#include "undo/schema/item_snapshot.hpp"
#include "undo/schema/job_snapshot.hpp"
#include "undo/schema/journal.hpp"
#include "undo/schema/move_snapshot.hpp"
#include "undo/schema/space_snapshot.hpp"

#include <memory>
#include <stdexcept>
#include <string>
#include <string_view>
#include <utility>
#include <variant>
#include <vector>

namespace serakki::session {

    std::unique_ptr<Session> create(std::unique_ptr<const config::Config> config, random::State random) {
        const auto &compiled = *config;
        /* Construct in place so the Outcome workspace can borrow sibling fields. */
        auto session = std::unique_ptr<Session>(new Session{
            .config = std::move(config),
            .population =
                {
                    std::vector<slot::LiveCount>(compiled.items.entries.size(), 0),
                    std::vector<slot::LiveCount>(compiled.groups.uids.size(), 0),
                },
            .random = random,
        });
        session->condition_scratch.groups.reserve(compiled.conditions.max_stack_depth);
        session->journal.entries.reserve(256);
        session->scratch_wheel.reserve(128);
        session->presentation.facts.reserve(presentation::fact::kLimit);
        return session;
    }

    std::unique_ptr<Session> create(std::string_view bytes) try {
        auto request = skb3::construct::read(bytes);
        const auto *checkpoint = std::get_if<checkpoint::Checkpoint>(&request.initial);
        const auto words = checkpoint ? checkpoint->random_words : std::get<random::State::Words>(request.initial);
        auto session = create(std::move(request.config), {.words = words});
        session->sequence = checkpoint ? checkpoint->sequence : 0;
        session->simple_mode = request.simple_mode;
        session->identity_cursor = checkpoint ? checkpoint->identity_cursor : 0;
        session->header.time = session->config->start.time;
        session->header.playlist_uid = session->config->playlists.default_uid;
        if (checkpoint) {
            restore(*session, checkpoint->state);
        }
        return session;
    } catch (const std::invalid_argument &) {
        throw error::make(serakki::error::WireErrorCode::invalid_message, "Invalid Engine input.");
    }

} // namespace serakki::session
