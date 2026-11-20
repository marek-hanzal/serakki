#pragma once

#include "config/service/config.hpp"

#include <array>
#include <cstdint>
#include <memory>

namespace serakki::inline next {
    struct SessionPreferences {
        bool simple_mode = false, cheats = false;
    };

    // One world session: the compiled configuration, the world random stream and
    // the session preferences, which saves never carry.
    class Session {
      public:
        Session(std::unique_ptr<const Config> config, std::array<std::uint32_t, 4> random, SessionPreferences preferences)
            : config_(std::move(config)), random_(random), preferences_(preferences) {
        }

        [[nodiscard]] const Config &config() const noexcept {
            return *config_;
        }

      private:
        std::unique_ptr<const Config> config_;
        std::array<std::uint32_t, 4> random_;
        SessionPreferences preferences_;
    };
} // namespace serakki::inline next
