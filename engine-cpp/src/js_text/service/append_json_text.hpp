#pragma once

#include <memory_resource>
#include <string>
#include <string_view>

namespace serakki {

// Current logical text is valid UTF-8. This is the shared JSON text boundary,
// including keys and raw Config/error strings; exact UTF-16 transport belongs to
// the future JS text codec, not to private placeholder bytes in this escaper.
// The source may alias the output, including a view of its current contents.
void append_json_text(std::pmr::string &output, std::string_view utf8);

} // namespace serakki
