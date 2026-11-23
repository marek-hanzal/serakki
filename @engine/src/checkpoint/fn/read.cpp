#include "checkpoint/fn/read.hpp"

#include "checkpoint/schema/checkpoint.hpp"
#include "error/failure.hpp"
#include "identity/schema/identity.hpp"
#include "item-state/schema/item_state.hpp"
#include "job-state/schema/job_state.hpp"
#include "random/service/random_service.hpp"
#include "runtime-state/fn/validate.hpp"
#include "runtime-state/schema/state.hpp"
#include "runtime-state/fn/read.hpp"
#include "space-state/schema/space_state.hpp"
#include "skb3-reader/fn/cursor.hpp"
#include "skb3-reader/fn/read.hpp"

#include <cstdint>
#include <limits>
#include <utility>
#include <vector>
#include <string>

namespace serakki::checkpoint::skb3 {

namespace wire = serakki::skb3;

serakki::checkpoint::Checkpoint read(serakki::skb3::Reader &reader, const neon::Config &config) {
    using neon::Failure;
    using neon::WireErrorCode;
    using serakki::identity::Identity;
    using serakki::random::RandomService;

    const auto sequence = wire::reader::safe_int(reader, false);
    const auto identity_cursor = wire::reader::safe_int(reader, false);
    RandomService::Words random_words{};
    bool random_word_out_of_range = false;
    for (std::uint32_t word_index = 0; word_index < 4; ++word_index) {
        const auto encoded_word = wire::reader::safe_int(reader, false);
        if (encoded_word > std::numeric_limits<RandomService::Word>::max()) random_word_out_of_range = true;
        random_words[word_index] = static_cast<RandomService::Word>(encoded_word);
    }

    bool has_invalid_numeric_value =
        random_word_out_of_range || ((random_words[0] | random_words[1] | random_words[2] | random_words[3]) == 0);
    auto runtime_state = serakki::runtime::state::skb3::read(reader, has_invalid_numeric_value);
    wire::reader::require_complete(reader);
    if (has_invalid_numeric_value) {
        throw Failure(WireErrorCode::invalid_runtime, "Invalid numeric checkpoint.");
    }

    runtime::state::validate(runtime_state, config);
    auto check_issued_identity = [&](Identity identity) {
        if (identity == 0 || identity > identity_cursor) {
            throw Failure(WireErrorCode::invalid_runtime, "Invalid numeric checkpoint.");
        }
    };
    for (const auto &space : runtime_state.spaces) check_issued_identity(space.id);
    for (const auto &item : runtime_state.items) {
        check_issued_identity(item.id);
        check_issued_identity(item.revision);
        if (item.hold) check_issued_identity(item.hold);
    }
    for (const auto &job : runtime_state.jobs) check_issued_identity(job.id);
    return {std::move(runtime_state), identity_cursor, sequence, random_words};
}

}
