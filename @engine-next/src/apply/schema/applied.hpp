#pragma once

#include "failure/constant/failure_code.hpp"
#include "failure/schema/failure.hpp"
#include "identity/service/identity_issuer.hpp"
#include "journal/service/journal.hpp"
#include "random/service/random.hpp"
#include "receipt/service/receipt_log.hpp"
#include "world/service/world_read.hpp"

#include <expected>
#include <optional>
#include <string>

namespace serakki::inline next {
    // The live World effects write and the streams they consume. Identities and
    // draws stay consumed when an attempt rolls back.
    struct ApplyContext {
        World &world;
        Journal &journal;
        IdentityIssuer &issuer;
        Random &random;
        ReceiptLog &receipts;
    };

    // An effect's settlement: a refusal (the value) leaves its attempt to roll
    // back; a fault (the error) aborts the whole command.
    using Applied = std::expected<std::optional<Failure>, Failure>;

    inline Applied done() {
        return std::optional<Failure>{};
    }
    inline Applied refused(Failure failure) {
        return std::optional<Failure>{std::move(failure)};
    }

    // Refusals as a command reports them.
    namespace refusal {
        inline Failure held(Identity item) {
            FailureFields fields;
            fields.item_id = item;
            return ReferencedFailure{failure_code::item_held, std::move(fields)};
        }
        inline Failure reasoned(std::uint32_t code, std::string reason) {
            FailureFields fields;
            fields.reason = std::move(reason);
            return ReferencedFailure{code, std::move(fields)};
        }
        inline Failure full() {
            return reasoned(failure_code::placement_unavailable, "board:full");
        }
        inline Failure destination(std::string reason) {
            return reasoned(failure_code::destination_unavailable, std::move(reason));
        }
        inline Failure space(Identity space, Uid definition) {
            if (space == 0 && definition == 0)
                return BareFailure{failure_code::space_not_found};
            FailureFields fields;
            if (space != 0)
                fields.space = space;
            if (definition != 0)
                fields.space_uid = definition;
            return ReferencedFailure{failure_code::space_not_found, std::move(fields)};
        }
    } // namespace refusal
} // namespace serakki::inline next
