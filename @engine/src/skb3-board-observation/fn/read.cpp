#include "skb3-board-observation/fn/read.hpp"

#include "board-observation/schema/actor.hpp"
#include "board-observation/schema/board.hpp"
#include "identity/schema/identity.hpp"
#include "skb3-reader/fn/cursor.hpp"
#include "skb3-reader/fn/read.hpp"
#include "skb3/schema/reader.hpp"

#include <cstddef>
#include <cstdint>
#include <optional>
#include <vector>

namespace serakki::skb3::board::observation {

std::optional<serakki::board::observation::Board> read(Reader &reader) {
    using serakki::identity::Identity;
    std::optional<serakki::board::observation::Board> prev;
    if (reader::boolean(reader)) {
        const std::uint64_t epoch = reader::safe_int(reader, false);
        const Identity space = reader::safe_int(reader, true);
        const std::size_t n = reader::count(reader, 3);
        if (reader.failed) reader::require_complete(reader);
        prev.emplace(serakki::board::observation::Board{epoch, space, {}});
        prev->actors.reserve(n);
        for (std::size_t i = 0; i < n; ++i) {
            prev->actors.push_back({reader::safe_int(reader, true), reader::uid(reader), reader::uid(reader)});
        }
    }
    reader::require_complete(reader);
    return prev;
}

}
