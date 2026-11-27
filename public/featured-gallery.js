(function () {
  var root = document.querySelector("[data-featured]");
  if (!root) return;
  var cards = Array.prototype.slice.call(root.querySelectorAll("[data-card]"));
  var count = cards.length;
  if (!count) {
    root.hidden = true;
    return;
  }
  var index = 0;
  var live = root.querySelector("[data-live]");
  var stage = root.querySelector("[data-stage]");
  var prev = root.querySelector("[data-prev]");
  var next = root.querySelector("[data-next]");
  var announced = false;
  var startX = 0;
  var startY = 0;
  var tracking = false;

  function mod(value) {
    return (value % count + count) % count;
  }

  function limit() {
    if (window.matchMedia("(max-width: 699px)").matches) return 1;
    if (window.matchMedia("(max-width: 1023px)").matches) return 1;
    return 2;
  }

  function offsetFor(itemIndex) {
    if (count === 1) return 0;
    if (count === 2) return itemIndex === index ? 0 : 1;
    var raw = itemIndex - index;
    if (raw > count / 2) raw -= count;
    if (raw < -count / 2) raw += count;
    return raw;
  }

  function render(announce) {
    var maxSide = limit();
    cards.forEach(function (card, itemIndex) {
      var offset = offsetFor(itemIndex);
      var visible = offset === 0 || (Math.abs(offset) <= maxSide && Math.abs(offset) < count);
      card.dataset.offset = String(offset);
      card.dataset.hidden = visible ? "false" : "true";
      var pick = card.querySelector("[data-pick]");
      var copy = card.querySelector(".featured-copy");
      var image = card.querySelector("img");
      var active = offset === 0 && visible;
      if (!visible) {
        card.setAttribute("inert", "");
        card.setAttribute("aria-hidden", "true");
      } else if (active) {
        card.removeAttribute("inert");
        card.removeAttribute("aria-hidden");
      } else {
        card.removeAttribute("inert");
        card.removeAttribute("aria-hidden");
      }
      if (pick) {
        if (active || !visible) pick.tabIndex = -1;
        else pick.tabIndex = 0;
      }
      if (copy) {
        var links = copy.querySelectorAll("a");
        for (var i = 0; i < links.length; i += 1) {
          if (active) links[i].removeAttribute("tabindex");
          else links[i].tabIndex = -1;
        }
        if (active) copy.removeAttribute("inert");
        else copy.setAttribute("inert", "");
      }
      if (image) {
        image.loading = Math.abs(offset) <= 1 ? "eager" : "lazy";
        image.alt = active ? image.getAttribute("data-alt") || image.alt : "";
      }
    });
    if (prev) prev.hidden = count < 2;
    if (next) next.hidden = count < 2;
    if (announce && live) live.textContent = cards[index].getAttribute("data-name") || "";
  }

  cards.forEach(function (card) {
    var image = card.querySelector("img");
    if (image && !image.getAttribute("data-alt")) image.setAttribute("data-alt", image.alt);
  });

  function go(delta, announce) {
    if (count < 2) return;
    index = mod(index + delta);
    render(announce);
  }

  function select(nextIndex, moveFocus) {
    index = mod(nextIndex);
    render(true);
    if (!moveFocus) return;
    var title = cards[index].querySelector("[data-title]");
    if (title) title.focus();
  }

  root.addEventListener("click", function (event) {
    var pick = event.target.closest("[data-pick]");
    if (pick && root.contains(pick)) {
      select(Number(pick.getAttribute("data-pick")), true);
    }
  });
  if (prev) prev.addEventListener("click", function () { go(-1, true); });
  if (next) next.addEventListener("click", function () { go(1, true); });
  root.addEventListener("keydown", function (event) {
    if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
    var target = event.target;
    if (!root.contains(target)) return;
    event.preventDefault();
    go(event.key === "ArrowRight" ? 1 : -1, true);
  });
  if (stage) {
    stage.addEventListener("touchstart", function (event) {
      if (event.touches.length !== 1 || count < 2) return;
      startX = event.touches[0].clientX;
      startY = event.touches[0].clientY;
      tracking = true;
    }, { passive: true });
    stage.addEventListener("touchmove", function (event) {
      if (!tracking || !event.touches.length) return;
      var dx = event.touches[0].clientX - startX;
      var dy = event.touches[0].clientY - startY;
      if (Math.abs(dx) > Math.abs(dy) && Math.abs(dx) > 12) event.preventDefault();
    }, { passive: false });
    stage.addEventListener("touchend", function (event) {
      if (!tracking) return;
      tracking = false;
      var dx = event.changedTouches[0].clientX - startX;
      var dy = event.changedTouches[0].clientY - startY;
      if (Math.abs(dx) < 40 || Math.abs(dx) <= Math.abs(dy)) return;
      go(dx < 0 ? 1 : -1, true);
    });
  }
  window.addEventListener("resize", function () { render(false); });
  render(false);
  announced = true;
})();
