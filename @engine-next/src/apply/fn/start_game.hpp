#pragma once

#include "failure/schema/failure.hpp"
#include "identity/service/identity_issuer.hpp"
#include "receipt/service/receipt_log.hpp"
#include "world/service/world_read.hpp"

#include <expected>
#include <variant>
#include <vector>

namespace serakki::inline next {
    // Builds the configured start in an empty World: every initial Space in order
    // with its initial Board, each reported as a Space reset, then home becomes
    // current. Identities are issued in the contract order: a Space, then per
    // spawn its Item and the Item's revision. Deferred configuration faults
    // surface here at first use; a refusal leaves partial writes for the command
    // to abort.
    [[nodiscard]] std::expected<std::monostate, Failure>
    start_game(World &world, IdentityIssuer &issuer, ReceiptLog &receipts);
} // namespace serakki::inline next
