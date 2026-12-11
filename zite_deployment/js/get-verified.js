/* Opens the Get Verified dialog. The link still goes to /verification/ when script is off. */
(function () {
  var triggers = document.querySelectorAll("[data-get-verified]");
  var dialog = document.getElementById("get-verified");
  if (!dialog || !triggers.length) return;
  var last = null;

  function focusables() {
    return Array.prototype.filter.call(
      dialog.querySelectorAll("a[href], button:not([disabled]), [tabindex]:not([tabindex='-1'])"),
      function (el) {
        return !el.hasAttribute("disabled");
      }
    );
  }

  function setExpanded(open) {
    Array.prototype.forEach.call(triggers, function (trigger) {
      trigger.setAttribute("aria-expanded", open ? "true" : "false");
    });
  }

  function open(trigger) {
    last = trigger || null;
    dialog.hidden = false;
    document.body.classList.add("modal-open");
    setExpanded(true);
    var closeBtn = dialog.querySelector("[data-close]");
    if (closeBtn) closeBtn.focus();
  }

  function close() {
    dialog.hidden = true;
    document.body.classList.remove("modal-open");
    setExpanded(false);
    if (last && typeof last.focus === "function") last.focus();
  }

  Array.prototype.forEach.call(triggers, function (trigger) {
    trigger.addEventListener("click", function (event) {
      event.preventDefault();
      open(trigger);
    });
  });

  dialog.addEventListener("click", function (event) {
    if (event.target.closest("[data-close]")) {
      close();
      return;
    }
    if (!event.target.closest(".verify-modal-panel")) close();
  });

  document.addEventListener("keydown", function (event) {
    if (dialog.hidden) return;
    if (event.key === "Escape") {
      event.preventDefault();
      close();
      return;
    }
    if (event.key !== "Tab") return;
    var nodes = focusables();
    if (!nodes.length) return;
    var first = nodes[0];
    var end = nodes[nodes.length - 1];
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      end.focus();
    } else if (!event.shiftKey && document.activeElement === end) {
      event.preventDefault();
      first.focus();
    }
  });
})();
