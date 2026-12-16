// NgNativeFont: what @ng-native/expo's Fonts calls on expo-font, over a FontRegistrar, which the
// AppKit backend implements with CTFontManager, registering a font for this process only.
//
// - loadAsync(name, uri): registers the font file a `file:` uri or an absolute path names, or that
//   an `http(s):` uri serves (an asset from the dev server), downloaded into the cache first, and
//   makes `name` stand for its family. A file registered before is not registered again. A file
//   is read only where `files` lets it (FileAccess::readFor), and refused in the same words
//   whether or not it is there.
// - isLoaded(name), getLoadedFonts(): the names loaded, in the order they were.
// Text asks for a font by its name: FontLibrary::fontOf answers the font loaded under it, which the
// name draws, as expo-font's alias does on iOS, unless the text names a weight, which is picked
// among the faces of the font's family.
#pragma once

#include "ngn/native-module.h"
#include "ngn/file-system.h"
#include "ngn/network.h"

#include <map>
#include <memory>
#include <mutex>
#include <optional>
#include <string>
#include <vector>

namespace ngn {

struct RegisteredFont {
  std::string family;
  std::string postScriptName;
  // The face's weight (100 to 900) and whether it is slanted, where the registrar reads them: what
  // a toolkit that finds a face by its family, weight and style alone (Pango) draws the name in.
  std::optional<int> weight;
  bool italic{false};
};

class FontRegistrar {
 public:
  virtual ~FontRegistrar() = default;
  // Registers the first face in the file at `path`, or one already registered, for this process.
  // Throws std::runtime_error with the OS's reason when it cannot.
  virtual RegisteredFont registerFile(const std::string &path) = 0;
};

// The names fonts are loaded under, for the process: one library both the module and text layout
// read, kept across reloads, as the registered fonts are. Any thread.
class FontLibrary {
 public:
  void add(const std::string &name, RegisteredFont font);
  bool has(const std::string &name) const;
  // The family `name` stands for, or nothing for a name no font was loaded under.
  std::optional<RegisteredFont> fontOf(const std::string &name) const;
  std::vector<std::string> names() const;

 private:
  mutable std::mutex mutex_;
  std::map<std::string, RegisteredFont> fonts_;
  std::vector<std::string> order_;
};

// `downloads` is where a font served over http(s) is saved before it is registered.
std::shared_ptr<NativeModule> makeFontModule(
    std::shared_ptr<FontRegistrar> registrar,
    std::shared_ptr<FontLibrary> library,
    std::shared_ptr<Http> http,
    std::string downloads,
    std::shared_ptr<FileAccess> files);

} // namespace ngn
