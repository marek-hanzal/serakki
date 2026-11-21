#pragma once

#include <array>
#include <cstdint>

namespace serakki::random {

/**
 * Owns a Session's xoshiro128** stream. Each command draws from a copy
 * and Session commits that copy with the gameplay changes. Checkpoints
 * carry the words so restore resumes the same stream.
 */
class RandomService {
  public:
    /**
     * One state or output word of the xoshiro128** stream. Its width governs
     * the rotations in each draw and the range admitted from a checkpoint.
     */
    using Word = std::uint32_t;
    using Words = std::array<Word, 4>;

    /**
     * Starts or resumes a stream from its four words. At least one word
     * must be nonzero so the generator can advance.
     */
    explicit RandomService(Words words);

    /**
     * Current words in checkpoint order. Session uses them to detect
     * accepted draws and save the stream position.
     */
    [[nodiscard]] const Words &words() const noexcept;

    /**
     * Advances the stream once and returns its next 32-bit sample.
     */
    [[nodiscard]] Word word() noexcept;

    /**
     * Maps one stream word to a ticket in [0, count) for a positive count.
     * A single ticket leaves the stream untouched.
     */
    [[nodiscard]] std::uint64_t below(std::uint64_t count) noexcept;

    /**
     * Samples a safe-integer range from first through last. With exclusive
     * set, last is the upper bound of a half-open range. A single possible
     * value returns directly and preserves the stream position.
     */
    [[nodiscard]] std::uint64_t integer(std::uint64_t first, std::uint64_t last, bool exclusive = false);

    friend bool operator==(const RandomService &, const RandomService &) noexcept = default;

  private:
    Words state_;
};

}
