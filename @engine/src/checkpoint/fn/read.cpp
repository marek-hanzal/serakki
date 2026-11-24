#include "checkpoint/fn/read.hpp"

#include "checkpoint/schema/checkpoint.hpp"
#include "error/fn/make.hpp"
#include "error/schema/wire_error_code.hpp"
#include "identity/schema/identity.hpp"
#include "item-state/schema/item_state.hpp"
#include "job-state/schema/job_state.hpp"
#include "random/fn/valid.hpp"
#include "random/schema/state.hpp"
#include "session-state/fn/read.hpp"
#include "session-state/fn/validate.hpp"
#include "session-state/schema/state.hpp"
#include "skb3-reader/fn/cursor.hpp"
#include "skb3-reader/fn/read.hpp"
#include "space-state/schema/space_state.hpp"

#include <limits>
#include <string>
#include <utility>
#include <vector>

namespace serakki::checkpoint::skb3 {

    namespace wire = serakki::skb3;

    serakki::checkpoint::Checkpoint read(serakki::skb3::Reader &reader, const serakki::config::Config &config) {
        using serakki::error::WireErrorCode;
        using serakki::identity::Identity;
        using serakki::random::State;

        const auto sequence = wire::reader::safe_int(reader, false);
        const auto identity_cursor = wire::reader::safe_int(reader, false);
        State::Words random_words{};
        bool random_word_out_of_range = false;
        for (auto &word : random_words) {
            const auto encoded_word = wire::reader::safe_int(reader, false);
            if (encoded_word > std::numeric_limits<State::Word>::max()) {
                random_word_out_of_range = true;
            }
            word = static_cast<State::Word>(encoded_word);
        }

        bool has_invalid_numeric_value = random_word_out_of_range || !serakki::random::valid(random_words);
        auto runtime_state = serakki::session::state::skb3::read(reader, has_invalid_numeric_value);
        wire::reader::require_complete(reader);
        if (has_invalid_numeric_value) {
            throw error::make(WireErrorCode::invalid_runtime, "Invalid numeric checkpoint.");
        }

        session::state::validate(runtime_state, config);
        auto check_issued_identity = [&](Identity identity) {
            if (identity == 0 || identity > identity_cursor) {
                throw error::make(WireErrorCode::invalid_runtime, "Invalid numeric checkpoint.");
            }
        };
        for (const auto &space : runtime_state.spaces) {
            check_issued_identity(space.id);
        }
        for (const auto &item : runtime_state.items) {
            check_issued_identity(item.id);
            check_issued_identity(item.revision);
            if (item.hold) {
                check_issued_identity(item.hold);
            }
        }
        for (const auto &job : runtime_state.jobs) {
            check_issued_identity(job.id);
        }
        return {std::move(runtime_state), identity_cursor, sequence, random_words};
    }

} // namespace serakki::checkpoint::skb3
