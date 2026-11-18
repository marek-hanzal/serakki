#pragma once

#include <cstdint>
#include <stdexcept>

namespace serakki {
    using Identity = std::uint64_t;
    inline constexpr Identity last_identity = 9'007'199'254'740'991ULL;

    // This owner is deliberately outside every World undo scope.
    class IdentityIssuer {
      public:
        explicit IdentityIssuer(Identity cursor = 0) : cursor_(cursor) {
            if (cursor > last_identity)
                throw std::invalid_argument("Invalid session cursor.");
        }

        IdentityIssuer(const IdentityIssuer &) = delete;
        IdentityIssuer &operator=(const IdentityIssuer &) = delete;

        [[nodiscard]] Identity cursor() const noexcept {
            return cursor_;
        }

        [[nodiscard]] Identity issue() {
            if (cursor_ == last_identity)
                throw std::overflow_error("Runtime identity cursor exhausted.");
            return ++cursor_;
        }

      private:
        Identity cursor_;
    };
} // namespace serakki
