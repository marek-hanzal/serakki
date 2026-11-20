#pragma once

#include "identity/schema/identity.hpp"
#include "numeric/constant/safe_integer.hpp"

namespace serakki::inline next {
    // The session's single identity cursor. It lives outside the journal: an
    // identity issued by a refused command or a rolled-back attempt is never
    // issued again.
    class IdentityIssuer {
      public:
        explicit IdentityIssuer(Identity cursor = 0) noexcept : cursor_(cursor) {
        }

        [[nodiscard]] Identity issue() noexcept {
            return ++cursor_;
        }

        [[nodiscard]] Identity cursor() const noexcept {
            return cursor_;
        }

        // Identities past the JS-exact range refuse the command that issued them.
        [[nodiscard]] bool exhausted() const noexcept {
            return cursor_ > safe_integer;
        }

        // Pins an exhausted cursor at the range end after its command is refused.
        void settle() noexcept {
            if (cursor_ > safe_integer)
                cursor_ = safe_integer;
        }

      private:
        Identity cursor_;
    };
} // namespace serakki::inline next
