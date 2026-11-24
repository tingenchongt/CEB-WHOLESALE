(function () {
  var interest = new URLSearchParams(location.search).get("interest");
  var select = document.getElementById("product-interest");
  if (!interest || !select) return;
  for (var i = 0; i < select.options.length; i += 1) {
    if (select.options[i].value === interest) select.value = interest;
  }
})();
