// Fonts on Linux: a font file added to fontconfig for the process, and text naming it by the name
// it was loaded under. The name's family resolution and the module's calls are the core's.
#include "../fonts.h"
#include "../pango-text.h"
#include "mounted-views.h"

#include <doctest/doctest.h>
#include <fontconfig/fontconfig.h>
#include <glib.h>

#include <filesystem>
#include <limits>
#include <memory>
#include <optional>
#include <string>
#include <utility>

namespace {

// The first file fontconfig knows for a family that is still there, or empty: a copy an earlier
// test registered stays in fontconfig's list after the test deletes it.
std::string fileOf(const char *family) {
  FcPattern *pattern = FcNameParse(reinterpret_cast<const FcChar8 *>(family));
  FcObjectSet *objects = FcObjectSetBuild(FC_FILE, FC_FAMILY, nullptr);
  FcFontSet *fonts = FcFontList(nullptr, pattern, objects);
  std::string file;
  for (int i = 0; fonts && i < fonts->nfont && file.empty(); ++i) {
    FcChar8 *path = nullptr;
    if (FcPatternGetString(fonts->fonts[i], FC_FILE, 0, &path) == FcResultMatch &&
        std::filesystem::exists(reinterpret_cast<const char *>(path))) {
      file = reinterpret_cast<const char *>(path);
    }
  }
  if (fonts) {
    FcFontSetDestroy(fonts);
  }
  FcObjectSetDestroy(objects);
  FcPatternDestroy(pattern);
  return file;
}

double widthOf(const std::string &text, const std::string &family) {
  facebook::react::AttributedString string;
  facebook::react::TextAttributes attributes;
  attributes.fontFamily = family;
  attributes.fontSize = 20;
  string.appendFragment({text, attributes, {}});
  return ngn::gtk::layoutText(string, {}, std::numeric_limits<facebook::react::Float>::infinity()).size.width;
}

struct Copy {
  std::filesystem::path path;
  Copy(const std::string &from, const char *name) {
    gchar *dir = g_dir_make_tmp("ngn-fonts-XXXXXX", nullptr);
    path = std::filesystem::path(dir) / name;
    g_free(dir);
    std::filesystem::copy_file(from, path);
  }
  ~Copy() {
    std::filesystem::remove_all(path.parent_path());
  }
};

} // namespace

TEST_CASE("Fonts on Linux registers a font file with fontconfig, once, and refuses what is not a font") {
  auto source = fileOf("Source Code Pro");
  // In the CI image, with GTK's fonts.
  REQUIRE_FALSE(source.empty());
  Copy copy(source, "Code.otf");
  auto registrar = ngn::gtk::makeFontRegistrar();
  auto added = ngn::gtk::fontsAdded();
  auto font = registrar->registerFile(copy.path.string());
  CHECK(font.family == "Source Code Pro");
  CHECK_FALSE(font.postScriptName.empty());
  CHECK(ngn::gtk::fontsAdded() == added + 1);
  // Again: the same font, not added twice.
  CHECK(registrar->registerFile(copy.path.string()).family == "Source Code Pro");
  CHECK(ngn::gtk::fontsAdded() == added + 1);

  auto notFont = copy.path.parent_path() / "notes.txt";
  g_file_set_contents(notFont.c_str(), "not a font", -1, nullptr);
  CHECK_THROWS_WITH(registrar->registerFile(notFont.string()), "the file is not a font fontconfig reads");
  CHECK_THROWS_WITH(registrar->registerFile((copy.path.parent_path() / "missing.otf").string()), "there is no such file");
}

TEST_CASE("text names a loaded font by the name it was loaded under") {
  REQUIRE(ngn::testing::gtkReady());
  auto source = fileOf("Source Code Pro");
  // In the CI image, with GTK's fonts.
  REQUIRE_FALSE(source.empty());
  // Before the name is loaded it names no family: the fallback's i is narrow.
  double before = widthOf("iiiiiiiiii", "CodeFace");
  Copy copy(source, "CodeFace.otf");
  auto library = std::make_shared<ngn::FontLibrary>();
  library->add("CodeFace", ngn::gtk::makeFontRegistrar()->registerFile(copy.path.string()));
  ngn::gtk::useFontLibrary(library);
  // A monospaced i is as wide as an m.
  double after = widthOf("iiiiiiiiii", "CodeFace");
  CHECK(after > before * 1.5);
  CHECK(after == doctest::Approx(widthOf("mmmmmmmmmm", "CodeFace")).epsilon(0.01));
  ngn::gtk::useFontLibrary(nullptr);
}

TEST_CASE("a name a face was loaded under draws that face when the text names no weight or style") {
  REQUIRE(ngn::testing::gtkReady());
  // A family with a regular, a bold and a slanted file: the CI image's, or the Mac's.
  std::string family, regular, bold, slanted;
  for (const char *candidate : {"DejaVu Sans", "Georgia"}) {
    family = candidate;
    regular = fileOf((family + ":weight=80:slant=0").c_str());
    bold = fileOf((family + ":weight=200:slant=0").c_str());
    slanted = fileOf((family + ":weight=80:slant=100").c_str());
    if (slanted.empty()) {
      slanted = fileOf((family + ":weight=80:slant=110").c_str());
    }
    if (!regular.empty() && !bold.empty() && !slanted.empty()) {
      break;
    }
  }
  REQUIRE_FALSE(slanted.empty());
  // What loadFonts loads each @font-face under, and the engine names once it has picked the face,
  // dropping the weight and style the face already draws.
  Copy regularCopy(regular, "Face.ttf"), boldCopy(bold, "Face-700.ttf"), slantedCopy(slanted, "Face-italic.ttf");
  auto registrar = ngn::gtk::makeFontRegistrar();
  auto library = std::make_shared<ngn::FontLibrary>();
  library->add("Face", registrar->registerFile(regularCopy.path.string()));
  library->add("Face-700", registrar->registerFile(boldCopy.path.string()));
  library->add("Face-italic", registrar->registerFile(slantedCopy.path.string()));
  ngn::gtk::useFontLibrary(library);
  struct Restore {
    ~Restore() { ngn::gtk::useFontLibrary(nullptr); }
  } restore;
  // The weight and whether it is slanted of the face Pango draws the text in.
  auto drawnIn = [](const std::string &name, std::optional<facebook::react::FontWeight> weight = std::nullopt,
                    std::optional<facebook::react::FontStyle> style = std::nullopt) {
    facebook::react::AttributedString string;
    facebook::react::TextAttributes attributes;
    attributes.fontFamily = name;
    attributes.fontSize = 20;
    attributes.fontWeight = weight;
    attributes.fontStyle = style;
    string.appendFragment({"x", attributes, {}});
    auto text = ngn::gtk::layoutText(string, {}, std::numeric_limits<facebook::react::Float>::infinity());
    auto *run = static_cast<PangoGlyphItem *>(pango_layout_get_line_readonly(text.layout, 0)->runs->data);
    PangoFontDescription *description = pango_font_describe(run->item->analysis.font);
    auto drawn = std::make_pair(static_cast<int>(pango_font_description_get_weight(description)),
                                pango_font_description_get_style(description) != PANGO_STYLE_NORMAL);
    pango_font_description_free(description);
    return drawn;
  };
  CHECK(drawnIn("Face-700") == std::make_pair(700, false));
  CHECK(drawnIn("Face-italic") == std::make_pair(400, true));
  CHECK(drawnIn("Face") == std::make_pair(400, false));
  // A weight the text names is still picked among the family's faces.
  CHECK(drawnIn("Face", facebook::react::FontWeight::Bold).first == 700);
  CHECK(drawnIn("Face-700", facebook::react::FontWeight::Regular).first == 400);
  // A slanted face stays slanted, as Core Text draws it on macOS.
  CHECK(drawnIn("Face-italic", std::nullopt, facebook::react::FontStyle::Normal).second);
}
