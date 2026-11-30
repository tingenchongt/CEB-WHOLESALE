(function () {
  var params = new URLSearchParams(location.search);
  var interest = params.get("interest");
  var inquiry = params.get("inquiry");
  var select = document.getElementById("product-interest");
  if (interest && select) {
    for (var i = 0; i < select.options.length; i += 1) {
      if (select.options[i].value === interest) select.value = interest;
    }
  }
  if (inquiry) {
    var message = document.querySelector('textarea[name="message"]');
    if (message && !message.value) message.value = inquiry;
  }
  var email = params.get("email");
  var emailField = document.querySelector('input[name="email"]');
  if (email && emailField && !emailField.value) emailField.value = email;
})();
