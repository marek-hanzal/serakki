// ISAAC seeded-stream compatibility follows the installed Effect Random implementation.
// Derived from copyright (c) 2025 Effectful Technologies Inc. (MIT),
// copyright (c) 2018 William P. "Mac" McMeans (BSD), and
// copyright (c) 2012 Yves-Marie K. Rinquin (MIT).
//
// Redistribution and use in source and binary forms, with or without modification, are
// permitted provided that the following conditions are met:
// 1. Redistributions of source code must retain the above copyright notice, this list of
//    conditions and the following disclaimer.
// 2. Redistributions in binary form must reproduce the above copyright notice, this list
//    of conditions and the following disclaimer in the documentation and/or other materials
//    provided with the distribution.
// 3. Neither the name of isaacCSPRNG nor the names of its contributors may be used to
//    endorse or promote products derived from this software without specific prior written
//    permission.
// THIS SOFTWARE IS PROVIDED BY THE COPYRIGHT HOLDERS AND CONTRIBUTORS "AS IS" AND ANY
// EXPRESS OR IMPLIED WARRANTIES, INCLUDING, BUT NOT LIMITED TO, THE IMPLIED WARRANTIES OF
// MERCHANTABILITY AND FITNESS FOR A PARTICULAR PURPOSE ARE DISCLAIMED. IN NO EVENT SHALL
// THE COPYRIGHT HOLDER OR CONTRIBUTORS BE LIABLE FOR ANY DIRECT, INDIRECT, INCIDENTAL,
// SPECIAL, EXEMPLARY, OR CONSEQUENTIAL DAMAGES (INCLUDING, BUT NOT LIMITED TO, PROCUREMENT
// OF SUBSTITUTE GOODS OR SERVICES; LOSS OF USE, DATA, OR PROFITS; OR BUSINESS INTERRUPTION)
// HOWEVER CAUSED AND ON ANY THEORY OF LIABILITY, WHETHER IN CONTRACT, STRICT LIABILITY,
// OR TORT (INCLUDING NEGLIGENCE OR OTHERWISE) ARISING IN ANY WAY OUT OF THE USE OF THIS
// SOFTWARE, EVEN IF ADVISED OF THE POSSIBILITY OF SUCH DAMAGE.

#include "game_random/service/seeded_random.hpp"
#include "runtime_memory/service/runtime_memory.hpp"

#include <algorithm>
#include <bit>
#include <charconv>
#include <cmath>
#include <limits>
#include <memory_resource>
#include <stdexcept>
#include <utility>

namespace serakki {
namespace {

void mix(std::array<std::uint32_t, 8> &words) noexcept {
    words[0] ^= words[1] << 11U;
    words[3] += words[0];
    words[1] += words[2];
    words[1] ^= words[2] >> 2U;
    words[4] += words[1];
    words[2] += words[3];
    words[2] ^= words[3] << 8U;
    words[5] += words[2];
    words[3] += words[4];
    words[3] ^= words[4] >> 16U;
    words[6] += words[3];
    words[4] += words[5];
    words[4] ^= words[5] << 10U;
    words[7] += words[4];
    words[5] += words[6];
    words[5] ^= words[6] >> 4U;
    words[0] += words[5];
    words[6] += words[7];
    words[6] ^= words[7] << 8U;
    words[1] += words[6];
    words[7] += words[0];
    words[7] ^= words[0] >> 9U;
    words[2] += words[7];
    words[0] += words[1];
}

void append(SeedTicket &ticket, std::string_view text) {
    if (text.size() > ticket.bytes.size() - ticket.size)
        throw std::length_error("ECMAScript seed ticket exceeds its fixed buffer");
    std::copy(text.begin(), text.end(), ticket.bytes.begin() + ticket.size);
    ticket.size = static_cast<std::uint8_t>(ticket.size + text.size());
}

void append_zeroes(SeedTicket &ticket, int count) {
    for (int index = 0; index < count; ++index)
        append(ticket, "0");
}

} // namespace

struct SeededRandom::State {
    std::array<std::uint32_t, 256> memory{};
    std::array<std::uint32_t, 256> result{};
    std::uint32_t accumulator{};
    std::uint32_t last_result{};
    std::uint32_t counter{};
    std::uint16_t remaining = 256;

    void generate() noexcept {
        ++counter;
        last_result += counter;
        for (std::size_t index = 0; index < memory.size(); ++index) {
            switch (index & 3U) {
            case 0:
                accumulator ^= accumulator << 13U;
                break;
            case 1:
                accumulator ^= accumulator >> 6U;
                break;
            case 2:
                accumulator ^= accumulator << 2U;
                break;
            case 3:
                accumulator ^= accumulator >> 16U;
                break;
            default:
                std::unreachable();
            }
            accumulator += memory[(index + 128) & 255U];
            const auto current = memory[index];
            const auto next = memory[(current >> 2U) & 255U] + accumulator + last_result;
            memory[index] = next;
            last_result = memory[(next >> 10U) & 255U] + current;
            result[index] = last_result;
        }
    }

    std::uint32_t next_word() noexcept {
        if (remaining == 0) {
            generate();
            remaining = 256;
        }
        --remaining;
        return result[remaining];
    }
};

SeededRandom::SeededRandom(std::string_view utf8_seed, std::shared_ptr<RuntimeMemory> memory)
    : memory_(std::move(memory)) {
    if (!memory_)
        throw std::invalid_argument("SeededRandom requires an owning RuntimeMemory lease");
    state_ = std::allocate_shared<State>(std::pmr::polymorphic_allocator<State>{memory_.get()});
    auto &state = *state_;
    std::size_t word_index = 0;
    for (std::size_t offset = 0; offset < utf8_seed.size();) {
        const auto chunk_size = std::min(std::size_t{4}, utf8_seed.size() - offset);
        std::uint32_t word = 0;
        for (std::size_t byte = 0; byte < chunk_size; ++byte)
            word |= static_cast<std::uint32_t>(static_cast<unsigned char>(utf8_seed[offset + byte]))
                    << (8 * byte);
        state.result[word_index++ & 255U] += word;
        offset += chunk_size;
    }
    std::array<std::uint32_t, 8> words;
    words.fill(0x9e3779b9U);
    for (int iteration = 0; iteration < 4; ++iteration)
        mix(words);
    for (std::size_t offset = 0; offset < state.memory.size(); offset += words.size()) {
        for (std::size_t index = 0; index < words.size(); ++index)
            words[index] += state.result[offset + index];
        mix(words);
        std::copy(words.begin(), words.end(),
                  state.memory.begin() + static_cast<std::ptrdiff_t>(offset));
    }
    for (std::size_t offset = 0; offset < state.memory.size(); offset += words.size()) {
        for (std::size_t index = 0; index < words.size(); ++index)
            words[index] += state.memory[offset + index];
        mix(words);
        std::copy(words.begin(), words.end(),
                  state.memory.begin() + static_cast<std::ptrdiff_t>(offset));
    }
    state.generate();
}

SeededRandom &SeededRandom::operator=(SeededRandom other) noexcept {
    swap(other);
    return *this;
}

void SeededRandom::swap(SeededRandom &other) noexcept {
    memory_.swap(other.memory_);
    state_.swap(other.state_);
}

SeededRandom::State &SeededRandom::writable_state() {
    if (state_.use_count() != 1)
        state_ = std::allocate_shared<State>(std::pmr::polymorphic_allocator<State>{memory_.get()},
                                             *state_);
    return *state_;
}

std::uint64_t SeededRandom::next_u64() {
    auto &state = writable_state();
    const auto high = static_cast<std::uint64_t>(state.next_word()) << 32U;
    return high | state.next_word();
}

double SeededRandom::next_f64() {
    auto &state = writable_state();
    const auto high = state.next_word() & 0x1fffffU;
    const auto low = state.next_word();
    return (static_cast<double>(high) * 4'294'967'296.0 + static_cast<double>(low)) /
           9'007'199'254'740'992.0;
}

double SeededRandom::next_between(double min, double max) {
    const double width = max - min;
    const double scaled = next_f64() * width;
    const double value = scaled + min;
    if (value != max || min >= max || !std::isfinite(max))
        return value;
    if (max == 0.0)
        return -std::numeric_limits<double>::denorm_min();
    auto bits = std::bit_cast<std::uint64_t>(max);
    bits = max > 0.0 ? bits - 1 : bits + 1;
    return std::bit_cast<double>(bits);
}

SeedTicket seed_ticket(double value) {
    SeedTicket ticket;
    if (std::isnan(value)) {
        append(ticket, "NaN");
        return ticket;
    }
    if (!std::isfinite(value)) {
        append(ticket, value < 0.0 ? "-Infinity" : "Infinity");
        return ticket;
    }
    if (value == 0.0) {
        append(ticket, "0");
        return ticket;
    }
    if (value < 0.0) {
        append(ticket, "-");
        value = -value;
    }
    std::array<char, 64> raw{};
    const auto converted =
        std::to_chars(raw.data(), raw.data() + raw.size(), value, std::chars_format::general);
    if (converted.ec != std::errc{})
        throw std::runtime_error("Shortest seed ticket conversion failed");
    const std::string_view source{raw.data(), static_cast<std::size_t>(converted.ptr - raw.data())};
    const auto exponent_offset = source.find('e');
    const auto mantissa = source.substr(0, exponent_offset);
    std::array<char, 32> digits{};
    std::size_t digit_count = 0;
    int decimal_position = 0;
    bool fraction = false;
    for (char character : mantissa) {
        if (character == '.') {
            fraction = true;
            continue;
        }
        digits[digit_count++] = character;
        if (!fraction)
            ++decimal_position;
    }
    if (exponent_offset != std::string_view::npos) {
        auto exponent = source.substr(exponent_offset + 1);
        const bool negative = exponent.front() == '-';
        if (negative || exponent.front() == '+')
            exponent.remove_prefix(1);
        int magnitude = 0;
        for (char character : exponent)
            magnitude = magnitude * 10 + (character - '0');
        decimal_position += negative ? -magnitude : magnitude;
    }
    std::size_t first = 0;
    while (first + 1 < digit_count && digits[first] == '0') {
        ++first;
        --decimal_position;
    }
    while (digit_count > first + 1 && digits[digit_count - 1] == '0')
        --digit_count;
    const std::string_view significant{digits.data() + first, digit_count - first};
    const int exponent = decimal_position - 1;
    if (exponent >= -6 && exponent < 21) {
        if (decimal_position <= 0) {
            append(ticket, "0.");
            append_zeroes(ticket, -decimal_position);
            append(ticket, significant);
        } else if (decimal_position >= static_cast<int>(significant.size())) {
            append(ticket, significant);
            append_zeroes(ticket, decimal_position - static_cast<int>(significant.size()));
        } else {
            const auto split = static_cast<std::size_t>(decimal_position);
            append(ticket, significant.substr(0, split));
            append(ticket, ".");
            append(ticket, significant.substr(split));
        }
    } else {
        append(ticket, significant.substr(0, 1));
        if (significant.size() > 1) {
            append(ticket, ".");
            append(ticket, significant.substr(1));
        }
        append(ticket, exponent < 0 ? "e-" : "e+");
        std::array<char, 4> magnitude{};
        const auto formatted = std::to_chars(magnitude.data(), magnitude.data() + magnitude.size(),
                                             exponent < 0 ? -exponent : exponent);
        if (formatted.ec != std::errc{})
            throw std::runtime_error("Seed ticket exponent conversion failed");
        append(ticket,
               {magnitude.data(), static_cast<std::size_t>(formatted.ptr - magnitude.data())});
    }
    return ticket;
}

} // namespace serakki
