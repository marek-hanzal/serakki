#pragma once

#include <compare>
#include <memory>
#include <string_view>

namespace serakki {

class RuntimeMemory;
class RuntimeIdentity;

// Immutable external identity text. One pointer pins a pooled payload with a
// single-threaded reference count; retired identities leave no global history.
class IdentityText {
  public:
    IdentityText() noexcept = default;
    IdentityText(std::string_view utf8, std::shared_ptr<RuntimeMemory> memory);
    IdentityText(const IdentityText &other) noexcept;
    IdentityText(IdentityText &&other) noexcept;
    IdentityText &operator=(IdentityText other) noexcept;
    ~IdentityText() noexcept;

    void swap(IdentityText &other) noexcept;
    [[nodiscard]] bool present() const noexcept;
    [[nodiscard]] std::string_view text() const noexcept;
    [[nodiscard]] std::strong_ordering compare(const IdentityText &other) const noexcept;

    [[nodiscard]] static IdentityText prefixed(std::string_view prefix, const IdentityText &raw,
                                               std::shared_ptr<RuntimeMemory> memory);
    friend bool operator==(const IdentityText &first, const IdentityText &second) noexcept;
    friend std::strong_ordering operator<=>(const IdentityText &first,
                                            const IdentityText &second) noexcept;

  private:
    struct Payload;
    static IdentityText from_parts(std::string_view first, std::string_view second,
                                   std::shared_ptr<RuntimeMemory> memory);
    void release() noexcept;
    friend class RuntimeIdentity;

    Payload *payload_ = nullptr;
};

static_assert(sizeof(IdentityText) == sizeof(void *));

} // namespace serakki
