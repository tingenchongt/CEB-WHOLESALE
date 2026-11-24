(function () {
  var search = document.getElementById("catalog-search");
  var category = document.getElementById("catalog-category");
  var exw = document.getElementById("catalog-exw");
  var condition = document.getElementById("catalog-condition");
  var stock = document.getElementById("catalog-stock");
  var rows = Array.prototype.slice.call(document.querySelectorAll("[data-catalog-row]"));
  var empty = document.getElementById("catalog-empty");
  var chips = Array.prototype.slice.call(document.querySelectorAll("[data-chip]"));
  var brandBoxes = Array.prototype.slice.call(document.querySelectorAll("[data-brand]"));
  var brandRows = Array.prototype.slice.call(document.querySelectorAll("[data-brand-row]"));
  var brandSearch = document.getElementById("brand-search");
  var toggle = document.getElementById("catalog-brand-toggle");
  var panel = document.getElementById("catalog-brand-panel");
  if (!search || !rows.length) return;

  function selectedBrands() {
    return brandBoxes.filter(function (box) { return box.checked; }).map(function (box) { return box.getAttribute("data-brand"); });
  }

  function apply() {
    var query = search.value.trim().toLowerCase();
    var selectedCategory = category.value;
    var picked = selectedBrands();
    var visible = 0;
    rows.forEach(function (row) {
      var haystack = row.getAttribute("data-search") || "";
      var rowCategory = row.getAttribute("data-category") || "";
      var rowBrands = (row.getAttribute("data-brands") || "").split("|");
      var matchesQuery = !query || haystack.indexOf(query) !== -1;
      var matchesCategory = !selectedCategory || rowCategory === selectedCategory;
      var matchesBrand = !picked.length || picked.some(function (brand) { return rowBrands.indexOf(brand) !== -1; });
      var quoteFilters = (!exw.value && !condition.value && !stock.value) || true;
      var show = matchesQuery && matchesCategory && matchesBrand && quoteFilters;
      row.hidden = !show;
      if (show) visible += 1;
    });
    if (empty) empty.hidden = visible !== 0;
  }

  function closePanel() {
    if (!panel || !toggle) return;
    panel.hidden = true;
    toggle.setAttribute("aria-expanded", "false");
  }

  if (toggle && panel) {
    toggle.addEventListener("click", function () {
      var open = panel.hidden;
      panel.hidden = !open;
      toggle.setAttribute("aria-expanded", open ? "true" : "false");
      if (open && brandSearch) brandSearch.focus();
    });
    document.addEventListener("click", function (event) {
      if (!panel.hidden && !event.target.closest("[data-menu]")) closePanel();
    });
  }

  if (brandSearch) {
    brandSearch.addEventListener("input", function () {
      var query = brandSearch.value.trim().toLowerCase();
      brandRows.forEach(function (row) {
        row.hidden = query && (row.getAttribute("data-brand-row") || "").indexOf(query) === -1;
      });
    });
  }

  var reset = document.getElementById("catalog-reset");
  var applyButton = document.getElementById("catalog-apply");
  search.addEventListener("input", apply);
  if (reset) {
    reset.addEventListener("click", function () {
      search.value = "";
      category.value = "";
      if (exw) exw.value = "";
      if (condition) condition.value = "";
      if (stock) stock.value = "";
      brandBoxes.forEach(function (box) { box.checked = false; });
      if (brandSearch) {
        brandSearch.value = "";
        brandRows.forEach(function (row) { row.hidden = false; });
      }
      chips.forEach(function (chip) {
        chip.setAttribute("aria-pressed", chip.getAttribute("data-chip") === "" ? "true" : "false");
      });
      closePanel();
      apply();
    });
  }
  if (applyButton) applyButton.addEventListener("click", function () { closePanel(); apply(); });
  category.addEventListener("change", function () {
    chips.forEach(function (chip) {
      chip.setAttribute("aria-pressed", chip.getAttribute("data-chip") === category.value ? "true" : "false");
    });
    apply();
  });
  brandBoxes.forEach(function (box) { box.addEventListener("change", apply); });
  [exw, condition, stock].forEach(function (select) {
    if (select) select.addEventListener("change", apply);
  });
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
