/* Badge style picker on /verification/#badge-style.
   The CSS :has() rules already switch the snippet. This keeps the choice in the
   URL hash (#badge-option-a or #badge-option-b) so a picked style can be linked. */
(function () {
  var picker = document.getElementById("badge-style");
  if (!picker) return;
  var radios = picker.querySelectorAll('input[name="badge-style"]');
  var fromHash = document.getElementById(location.hash.slice(1));
  if (fromHash && fromHash.name === "badge-style") {
    fromHash.checked = true;
    picker.scrollIntoView();
  }
  for (var i = 0; i < radios.length; i++) {
    radios[i].addEventListener("change", function (event) {
      if (event.target.checked && window.history && history.replaceState) {
        history.replaceState(null, "", "#" + event.target.id);
      }
    });
  }
})();
