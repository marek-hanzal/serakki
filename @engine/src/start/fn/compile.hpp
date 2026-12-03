#pragma once

namespace serakki::outcome {
    struct Catalog;
}

namespace serakki::space {
    struct Catalog;
}

namespace serakki::skb3::value {
    struct Value;
}

namespace serakki::start {

    struct Definition;

    /* Binds the clock and home, and collects global navigation and placement destinations. */
    [[nodiscard]] Definition compile(
        skb3::value::Value authored,
        const space::Catalog &spaces,
        const outcome::Catalog &outcomes
    );

} // namespace serakki::start
