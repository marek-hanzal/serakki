#pragma once

#include <string>

namespace serakki::inline next {
    // The generated TypeScript codec of the whole SKB3 protocol and the hash of
    // its layout, which host and codec compare at load.
    struct TypeScriptProtocol {
        std::string encoder, decoder, hash;
    };

    [[nodiscard]] TypeScriptProtocol typescript_protocol();
} // namespace serakki::inline next
