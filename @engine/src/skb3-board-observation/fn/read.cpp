#include "skb3-board-observation/fn/read.hpp"

#include "board-observation/schema/actor.hpp"
#include "board-observation/schema/board.hpp"
#include "identity/schema/identity.hpp"
#include "skb3/service/reader.hpp"

#include <cstddef>
#include <cstdint>
#include <optional>
#include <vector>

namespace serakki::skb3::board::observation {

std::optional<serakki::board::observation::Board> read(Reader &reader) {
    using serakki::identity::Identity;
    std::optional<serakki::board::observation::Board> prev;
    if (reader.read_bool()) {
        const std::uint64_t epoch = reader.safe_int(false);
        const Identity space = reader.safe_int(true);
        const std::size_t n = reader.count(3);
        if (reader.failed()) reader.require_complete();
        prev.emplace(serakki::board::observation::Board{epoch, space, {}});
        prev->actors.reserve(n);
        for (std::size_t i = 0; i < n; ++i) {
            prev->actors.push_back({reader.safe_int(true), reader.uid(), reader.uid()});
        }
    }
    reader.require_complete();
    return prev;
}

}
