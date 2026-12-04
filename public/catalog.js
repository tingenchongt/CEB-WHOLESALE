(function () {
  var root = document.querySelector(".ceb-catalog-page");
  if (!root) return;
  var search = document.getElementById("catalog-search");
  var brand = document.getElementById("catalog-brand");
  var sort = document.getElementById("catalog-sort");
  var table = document.getElementById("catalog-table");
  var tbody = table ? table.querySelector("tbody") : null;
  var empty = document.getElementById("catalog-empty");
  var count = document.getElementById("catalog-count");
  var reset = document.getElementById("catalog-reset");
  var chips = Array.prototype.slice.call(root.querySelectorAll("[data-chip]"));
  var rows = Array.prototype.slice.call(root.querySelectorAll("[data-catalog-row]"));
  if (!search || !tbody || !rows.length) return;

  var category = "";

  function text(row, name) {
    return row.getAttribute(name) || "";
  }

  function compare(a, b, mode) {
    if (mode === "name-asc") return text(a, "data-name").localeCompare(text(b, "data-name"));
    if (mode === "name-desc") return text(b, "data-name").localeCompare(text(a, "data-name"));
    if (mode === "brand") {
      return text(a, "data-brand").localeCompare(text(b, "data-brand"))
        || text(a, "data-name").localeCompare(text(b, "data-name"));
    }
    if (mode === "category") {
      return text(a, "data-category").localeCompare(text(b, "data-category"))
        || text(a, "data-name").localeCompare(text(b, "data-name"));
    }
    return Number(text(a, "data-order")) - Number(text(b, "data-order"));
  }

  function apply() {
    var query = search.value.trim().toLowerCase();
    var picked = brand ? brand.value : "";
    var mode = sort ? sort.value : "featured";
    var visible = 0;
    rows.forEach(function (row) {
      var haystack = text(row, "data-search");
      var rowCategory = text(row, "data-category");
      var rowBrands = text(row, "data-brands").split("|");
      var show = (!query || haystack.indexOf(query) !== -1)
        && (!category || rowCategory === category)
        && (!picked || rowBrands.indexOf(picked) !== -1);
      row.hidden = !show;
      if (show) visible += 1;
    });
    rows.slice().sort(function (a, b) { return compare(a, b, mode); }).forEach(function (row) {
      tbody.appendChild(row);
    });
    if (count) count.textContent = visible + (visible === 1 ? " product" : " products");
    if (empty) empty.hidden = visible !== 0;
    if (table) table.hidden = visible === 0;
  }

  function setCategory(next) {
    category = next || "";
    chips.forEach(function (chip) {
      chip.setAttribute("aria-pressed", chip.getAttribute("data-chip") === category ? "true" : "false");
    });
  }

  search.addEventListener("input", apply);
  if (brand) brand.addEventListener("change", apply);
  if (sort) sort.addEventListener("change", apply);
  chips.forEach(function (chip) {
    chip.addEventListener("click", function () {
      setCategory(chip.getAttribute("data-chip") || "");
      apply();
    });
  });
  if (reset) {
    reset.addEventListener("click", function () {
      search.value = "";
      if (brand) brand.value = "";
      if (sort) sort.value = "featured";
      setCategory("");
      apply();
    });
  }
  apply();
})();
