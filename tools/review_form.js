(function () {
  var form = document.getElementById("review-form");
  var list = document.getElementById("review-list");
  var status = document.getElementById("review-status");
  if (!form || !list) return;

  function say(text) {
    if (status) status.textContent = text;
  }

  function card(review) {
    var item = document.createElement("article");
    item.className = "review-card";
    var title = document.createElement("h3");
    var who = review.display_name;
    if (review.organisation) who += ", " + review.organisation;
    title.textContent = who;
    var meta = document.createElement("p");
    meta.className = "review-meta";
    var bits = [review.rating + " of 5"];
    if (review.role) bits.push(review.role);
    bits.push(review.created_at);
    meta.textContent = bits.join(" - ");
    var body = document.createElement("p");
    body.textContent = review.comment;
    item.appendChild(title);
    item.appendChild(meta);
    item.appendChild(body);
    if (review.photo) {
      var img = document.createElement("img");
      img.src = review.photo;
      img.alt = "";
      img.width = 320;
      item.appendChild(img);
    }
    return item;
  }

  function load() {
    fetch("/api/reviews", { headers: { accept: "application/json" } })
      .then(function (res) { return res.ok ? res.json() : null; })
      .then(function (data) {
        list.replaceChildren();
        var empty = document.createElement("p");
        if (!data || !data.reviews || !data.reviews.length) {
          empty.textContent = "No published notes yet. A note is shown only after it is approved.";
          list.appendChild(empty);
          return;
        }
        var summary = document.createElement("p");
        summary.textContent = data.count + " published notes.";
        list.appendChild(summary);
        data.reviews.forEach(function (review) { list.appendChild(card(review)); });
      })
      .catch(function () {
        list.textContent = "Published notes are not available yet.";
      });
  }

  function compress(file) {
    return new Promise(function (resolve, reject) {
      if (!file) { resolve(""); return; }
      var img = new Image();
      var url = URL.createObjectURL(file);
      img.onload = function () {
        var maxSide = 1280;
        var scale = Math.min(1, maxSide / Math.max(img.width, img.height));
        var canvas = document.createElement("canvas");
        canvas.width = Math.max(1, Math.round(img.width * scale));
        canvas.height = Math.max(1, Math.round(img.height * scale));
        canvas.getContext("2d").drawImage(img, 0, 0, canvas.width, canvas.height);
        URL.revokeObjectURL(url);
        var quality = 0.8;
        function step() {
          var data = canvas.toDataURL("image/jpeg", quality);
          var body = data.split(",")[1] || "";
          if (body.length < 220000) { resolve(body); return; }
          if (quality < 0.5) { reject(new Error("photo")); return; }
          quality = Math.round((quality - 0.1) * 10) / 10;
          step();
        }
        step();
      };
      img.onerror = function () {
        URL.revokeObjectURL(url);
        reject(new Error("photo"));
      };
      img.src = url;
    });
  }

  form.addEventListener("submit", function (event) {
    event.preventDefault();
    var data = new FormData(form);
    var file = data.get("photo");
    say("Sending.");
    compress(file && file.size ? file : null)
      .then(function (photo) {
        var payload = {
          rating: Number(data.get("rating")),
          display_name: data.get("display_name"),
          organisation: data.get("organisation") || "",
          role: data.get("role") || "",
          comment: data.get("comment"),
          email: data.get("email") || "",
          consent: data.get("consent") === "yes",
          company_url: data.get("company_url") || "",
          photo_jpeg: photo
        };
        return fetch("/api/reviews", {
          method: "POST",
          headers: { "content-type": "application/json", accept: "application/json" },
          body: JSON.stringify(payload)
        });
      })
      .then(function (res) {
        return res.json().then(function (body) {
          return { ok: res.ok, status: res.status, body: body };
        });
      })
      .then(function (result) {
        if (result.ok) {
          form.reset();
          say(result.body.message || "Thank you. This note is not public yet. It is reviewed before it is shown.");
          return;
        }
        if (result.status === 503) say("Notes are not being stored yet.");
        else if (result.status === 429) say("Too many notes from this network today. Try again tomorrow.");
        else say("The note was not saved. Check the rating, the comment, and the consent box.");
      })
      .catch(function () { say("The note was not saved."); });
  });

  load();
})();
