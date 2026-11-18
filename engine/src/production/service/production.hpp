#pragma once

#include "condition/service/conditions.hpp"
#include "game_error/error/failure.hpp"
#include "production/schema/start_refusal.hpp"
#include "production/service/material_allocator.hpp"
#include "receipt/service/receipt_arena.hpp"

#include <expected>

namespace serakki {
class Production {
  public:
    struct HeldOwner {
        Identity id;
    };

    Production(const Catalog &catalog, Conditions &conditions)
        : catalog_(catalog), conditions_(conditions), materials_(catalog) {}
    Production(const Production &) = delete;
    Production &operator=(const Production &) = delete;

    // Caller owns the World undo/receipt scope. Every expected refusal precedes
    // writes and ID issuance. Fatal/allocation errors propagate to that rollback;
    // callers must never convert them into another candidate's expected skip.
    [[nodiscard]] std::expected<JobHandle, StartRefusal> start(World &world, ReceiptArena &receipts,
                                                               ItemHandle owner, CatalogSlot recipe,
                                                               const FrameFacts &facts);
    [[nodiscard]] std::expected<void, HeldOwner> cancel(World &world, ReceiptArena &receipts,
                                                        JobHandle job);

  private:
    void pay(World &world, ReceiptArena &receipts, Identity consumer);
    const Catalog &catalog_;
    Conditions &conditions_;
    MaterialAllocator materials_;
};

// Session callers convert an expected start refusal to the public failure code.
[[nodiscard]] Failure start_error(StartRefusal refusal);
} // namespace serakki
