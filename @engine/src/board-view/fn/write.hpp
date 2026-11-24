#pragma once

#include "board-view/schema/notice.hpp"
#include <cstdint>
#include <optional>

namespace serakki::board::view {
    struct View;
}

namespace serakki::skb3 {
    struct Writer;
}

namespace serakki::board::view::skb3 {

    /*
     * Writes the same Board view for direct reads and publication. An epoch
     * identifies the observed Board generation. A publication can carry a
     * notice that tells the host how to settle a rebuilt or destroyed Board.
     */
    void write(
        serakki::skb3::Writer &writer,
        const serakki::board::view::View &board,
        std::uint64_t epoch,
        const std::optional<serakki::board::view::Notice> &notice
    );

} // namespace serakki::board::view::skb3
