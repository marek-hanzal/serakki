#pragma once

namespace serakki::config {
    struct Config;
}

namespace serakki::contact {

    struct Index;

    /*
     * Resolves the contact index after all Item rules and selectors are admitted.
     * Selectors share one precedence across the pair table and sparse rows.
     */
    [[nodiscard]] Index build(const serakki::config::Config &config);

} // namespace serakki::contact
