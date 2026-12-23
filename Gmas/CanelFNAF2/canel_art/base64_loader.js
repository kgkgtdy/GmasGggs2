// Loads base64 image text files at runtime in the browser.
// Nothing is decoded outside the game. The browser decodes the data URL itself.
(function () {
  function stripPrefix(text) {
    text = text.trim();
    var m = text.match(/^data:image\/[a-zA-Z+]+;base64,/);
    return m ? text.slice(m[0].length) : text;
  }
  // Returns a Promise that resolves to an <img> element for a base64 text file.
  window.loadBase64Image = function (txtUrl, mime) {
    return fetch(txtUrl)
      .then(function (r) { return r.text(); })
      .then(function (text) {
        var img = new Image();
        img.src = "data:" + (mime || "image/png") + ";base64," + stripPrefix(text);
        return img.decode ? img.decode().then(function () { return img; }) : img;
      });
  };
  // Named slots used by the game.
  window.CANEL_ART = {
    thumbnail: "thumbnail_base64.txt",
    monster: "monster_base64.txt"
  };
})();
