#include "game_time/schema/game_time.hpp"

#include <cmath>

namespace serakki {
namespace {

constexpr std::uint32_t units_per_day = 14'400'000;

}

GameTime::GameTime(std::uint32_t units) noexcept : units_(units) {}

std::expected<GameTime, GameTimeIssue> GameTime::from_minutes(double minutes) {
    if (!std::isfinite(minutes))
        return std::unexpected(GameTimeIssue::non_finite);
    if (minutes < 0.0 || minutes >= 1440.0)
        return std::unexpected(GameTimeIssue::out_of_range);
    const double scaled = minutes * 10'000.0;
    const double lower = std::floor(scaled);
    const double units = scaled - lower < 0.5 ? lower : lower + 1.0;
    return GameTime{static_cast<std::uint32_t>(units) % units_per_day};
}

std::expected<GameTime, GameTimeIssue> GameTime::from_units(std::uint32_t units) {
    if (units >= units_per_day)
        return std::unexpected(GameTimeIssue::out_of_range);
    return GameTime{units};
}

std::uint32_t GameTime::units() const noexcept { return units_; }

double GameTime::minutes() const noexcept { return static_cast<double>(units_) / 10'000.0; }

GameTime GameTime::advance_step() const noexcept {
    return GameTime{(units_ + 375) % units_per_day};
}

} // namespace serakki
