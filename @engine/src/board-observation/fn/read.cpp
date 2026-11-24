#include "board-observation/fn/read.hpp"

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

namespace serakki::board::observation::skb3 {

    namespace wire = serakki::skb3;

    std::optional<serakki::board::observation::Board> read(serakki::skb3::Reader &reader) {
        using serakki::identity::Identity;
        std::optional<serakki::board::observation::Board> prev;
        if (wire::reader::boolean(reader)) {
            const std::uint64_t epoch = wire::reader::safe_int(reader, false);
            const Identity space = wire::reader::safe_int(reader, true);
            const std::size_t n = wire::reader::count(reader, 3);
            if (reader.failed) {
                wire::reader::require_complete(reader);
            }
            prev.emplace(serakki::board::observation::Board{epoch, space, {}});
            prev->actors.reserve(n);
            for (std::size_t i = 0; i < n; ++i) {
                prev->actors.push_back(
                    {wire::reader::safe_int(reader, true), wire::reader::uid(reader), wire::reader::uid(reader)}
                );
            }
        }
        wire::reader::require_complete(reader);
        return prev;
    }

} // namespace serakki::board::observation::skb3
