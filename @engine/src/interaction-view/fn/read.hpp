#pragma once

namespace serakki::skb3 {
    struct Reader;
}

namespace serakki::interaction::view {
    struct Target;
}

namespace serakki::interaction::view::skb3 {

    /*
     * Reads the target shared by interaction.target and a semantic Drop. The
     * cell is mandatory. An occupied target carries its Item ID and definition
     * UID so the command can resolve it against the live Board.
     */
    Target read(serakki::skb3::Reader &reader) noexcept;

} // namespace serakki::interaction::view::skb3
