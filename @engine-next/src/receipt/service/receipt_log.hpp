#pragma once

#include "receipt/schema/event.hpp"

#include <cstddef>
#include <span>
#include <vector>

namespace serakki::inline next {
    // One raw gameplay fact, kept for publication by the command's final World.
    struct Receipt {
        Event event;
        // item:disappeared: the replacement successor, and whether the retirement shows.
        Identity successor = 0;
        bool visible = true;
        // A navigation (a CurrentSpaceChanged event) is never published itself: it
        // only names the Space a command destroyed; the command reports one change.
        bool navigation = false;
        // space:reset: the first Board of a new Space instance, which owns no rebuild notice.
        bool initialization = false;
    };

    // The receipts of one command in processing order. An attempt truncates to
    // its mark when it is refused; a caller reserves a slot when its own fact
    // must precede the facts of the effects it runs.
    class ReceiptLog {
      public:
        [[nodiscard]] std::size_t mark() const noexcept {
            return receipts_.size();
        }
        void truncate(std::size_t mark) noexcept {
            receipts_.resize(mark);
        }
        void clear() noexcept {
            receipts_.clear();
        }
        std::size_t append(Receipt receipt) {
            receipts_.push_back(std::move(receipt));
            return receipts_.size() - 1;
        }
        [[nodiscard]] Receipt &operator[](std::size_t index) noexcept {
            return receipts_[index];
        }
        [[nodiscard]] std::span<const Receipt> receipts() const noexcept {
            return receipts_;
        }

      private:
        std::vector<Receipt> receipts_;
    };
} // namespace serakki::inline next
