#pragma once

#include <cstdint>
#include <expected>

namespace serakki {

enum class GameTimeIssue : std::uint8_t { non_finite, out_of_range };

class GameTime {
  public:
    GameTime() = default;
    [[nodiscard]] static std::expected<GameTime, GameTimeIssue> from_minutes(double minutes);
    [[nodiscard]] static std::expected<GameTime, GameTimeIssue> from_units(std::uint32_t units);
    [[nodiscard]] std::uint32_t units() const noexcept;
    [[nodiscard]] double minutes() const noexcept;
    [[nodiscard]] GameTime advance_step() const noexcept;

    friend bool operator==(GameTime, GameTime) = default;

  private:
    explicit GameTime(std::uint32_t units) noexcept;
    std::uint32_t units_{};
};

} // namespace serakki
