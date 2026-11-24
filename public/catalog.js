(function () {
  var search = document.getElementById("catalog-search");
  var category = document.getElementById("catalog-category");
  var brand = document.getElementById("catalog-brand");
  var rows = Array.prototype.slice.call(document.querySelectorAll("[data-catalog-row]"));
  var empty = document.getElementById("catalog-empty");
  var count = document.getElementById("catalog-count");
  var chips = Array.prototype.slice.call(document.querySelectorAll("[data-chip]"));
  if (!search || !rows.length) return;

  function apply() {
    var query = search.value.trim().toLowerCase();
    var selectedCategory = category.value;
    var selectedBrand = brand.value;
    var visible = 0;
    rows.forEach(function (row) {
      var haystack = row.getAttribute("data-search") || "";
      var rowCategory = row.getAttribute("data-category") || "";
      var rowBrands = row.getAttribute("data-brands") || "";
      var matchesQuery = !query || haystack.indexOf(query) !== -1;
      var matchesCategory = !selectedCategory || rowCategory === selectedCategory;
      var matchesBrand = !selectedBrand || rowBrands.split("|").indexOf(selectedBrand) !== -1;
      var show = matchesQuery && matchesCategory && matchesBrand;
      row.hidden = !show;
      if (show) visible += 1;
    });
    if (empty) empty.hidden = visible !== 0;
    if (count) count.textContent = visible + (visible === 1 ? " line" : " lines");
  }

  var reset = document.getElementById("catalog-reset");
  var applyButton = document.getElementById("catalog-apply");
  search.addEventListener("input", apply);
  if (reset) {
    reset.addEventListener("click", function () {
      search.value = "";
      category.value = "";
      brand.value = "";
      chips.forEach(function (chip) {
        chip.setAttribute("aria-pressed", chip.getAttribute("data-chip") === "" ? "true" : "false");
      });
      apply();
    });
  }
  if (applyButton) applyButton.addEventListener("click", apply);
  category.addEventListener("change", function () {
    chips.forEach(function (chip) {
      chip.setAttribute("aria-pressed", chip.getAttribute("data-chip") === category.value ? "true" : "false");
    });
    apply();
  });
  brand.addEventListener("change", apply);
  chips.forEach(function (chip) {
    chip.addEventListener("click", function () {
      category.value = chip.getAttribute("data-chip") || "";
      chips.forEach(function (item) {
        item.setAttribute("aria-pressed", item === chip ? "true" : "false");
      });
      apply();
    });
  });
  apply();
})();
