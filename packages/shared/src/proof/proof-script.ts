/**
 * The proof page's behaviour, as a string because it ships inside the
 * generated HTML.
 *
 * It reads one `PROOF` object that the generator writes into the page, and it
 * does three things: prove the generated CSS is actually loaded, swap the real
 * webfont in and out the way a visitor's browser does, and measure both states
 * so the difference is a number and not an impression.
 */
export const PROOF_SCRIPT = `
(function () {
  var data = window.__FONTSHIM_PROOF__;
  var faces = [];
  var loaded = false;
  var looping = null;

  /* ── The generated CSS has to be there, or nothing below means anything. ── */

  function stylesheetMissing() {
    var probe = getComputedStyle(document.documentElement)
      .getPropertyValue(data.families[0].customProperty);
    return probe.trim() === '';
  }

  /* ── Which platform font this machine actually fell back to. ──────────── */

  function widthOf(text, family) {
    var el = document.createElement('span');
    el.textContent = text;
    el.style.cssText = 'position:absolute;left:-9999px;top:0;white-space:nowrap;font-size:72px;';
    el.style.fontFamily = family;
    document.body.appendChild(el);
    var width = el.getBoundingClientRect().width;
    document.body.removeChild(el);
    return width;
  }

  /*
   * A face whose local() does not resolve is skipped by the browser, so the
   * text renders in the document default instead. Comparing against a family
   * that certainly does not exist is what separates the two.
   */
  function resolvedFallback(family) {
    var sample = 'Handgloves 0123456789';
    var absent = widthOf(sample, '"__fontshim_absent__"');
    for (var i = 0; i < family.fallbackFaces.length; i++) {
      var face = family.fallbackFaces[i];
      if (Math.abs(widthOf(sample, '"' + face.faceName + '"') - absent) > 0.5) {
        return face.platformFont;
      }
    }
    return null;
  }

  /* ── Loading and unloading the real webfont. ──────────────────────────── */

  function buildFaces() {
    data.families.forEach(function (family) {
      family.faces.forEach(function (face) {
        faces.push(new FontFace(family.fontFamily, 'url(' + face.src + ')', {
          weight: face.weight,
          style: face.style,
        }));
      });
    });
  }

  function setWebfont(on) {
    if (on === loaded) return Promise.resolve();
    loaded = on;
    document.body.classList.toggle('is-webfont', on);
    document.getElementById('state').innerHTML = on
      ? 'webfont <b>loaded</b>'
      : 'webfont <b>not loaded</b>';
    document.getElementById('swap').textContent = on ? 'Show fallback' : 'Show webfont';

    if (!on) {
      faces.forEach(function (face) { document.fonts.delete(face); });
      return document.fonts.ready;
    }
    return Promise.all(faces.map(function (face) {
      return face.load().then(function (ready) { document.fonts.add(ready); });
    })).then(function () { return document.fonts.ready; });
  }

  /* ── Measuring. ───────────────────────────────────────────────────────── */

  /*
   * Two frames after the font set changes, layout has caught up. A background
   * tab never paints, so requestAnimationFrame alone would leave the numbers
   * blank until someone looked at it; the timer is what guarantees an answer.
   */
  function settled() {
    return document.fonts.ready.then(function () {
      return new Promise(function (resolve) {
        var done = false;
        var finish = function () { if (!done) { done = true; resolve(); } };
        requestAnimationFrame(function () { requestAnimationFrame(finish); });
        setTimeout(finish, 400);
      });
    });
  }

  function measure() {
    var readings = {};
    document.querySelectorAll('[data-specimen]').forEach(function (node) {
      readings[node.dataset.specimen] = {
        width: node.querySelector('.specimen__line').getBoundingClientRect().width,
        height: node.querySelector('.specimen__body').getBoundingClientRect().height,
      };
    });
    return readings;
  }

  /** The fallback stated from the webfont's side: how far off the settled text it is. */
  function drift(fallback, webfont) {
    if (!webfont) return 0;
    return (fallback - webfont) / webfont * 100;
  }

  function format(value) {
    var rounded = Math.abs(value) < 0.05 ? 0 : value;
    return (rounded > 0 ? '+' : '') + rounded.toFixed(2) + '%';
  }

  /*
   * The headline is the width drift alone. Block height is the shift you
   * actually see, but it moves in whole line boxes: a fallback 1% too wide can
   * cost a line where one 7% too narrow does not, and a summary built on that
   * would rank the two columns by luck rather than by accuracy.
   */
  function fill(readings) {
    var worst = { shim: 0, plain: 0 };
    var moved = {};

    document.querySelectorAll('[data-cell]').forEach(function (cell) {
      var reading = readings[cell.dataset.cell];
      if (!reading) return;
      var value = drift(reading.fallback, reading.webfont);
      cell.textContent = format(value);
      cell.classList.remove('pending');
      cell.classList.add(cell.dataset.kind);
      if (cell.dataset.metric === 'width' && Math.abs(value) > Math.abs(worst[cell.dataset.kind])) {
        worst[cell.dataset.kind] = value;
      }
      var family = cell.closest('section').dataset.family;
      moved[family] = moved[family] || Math.abs(value) > 0.05;
    });

    /*
     * A family that did not budge in either column usually means the visitor
     * already owns a font by that name: it sits first in both stacks, so the
     * browser never fell back and there was nothing for the overrides to fix.
     * Saying so beats a table of zeroes that reads as a broken tool.
     */
    data.families.forEach(function (family) {
      if (moved[family.id]) return;
      var node = document.getElementById('meta-' + family.id);
      node.textContent = 'Nothing moved in either column: a font named ' + family.fontFamily +
        ' is already installed on this machine, so the browser never had to fall back.';
    });

    document.getElementById('worst-shim').textContent = format(worst.shim);
    document.getElementById('worst-plain').textContent = format(worst.plain);
  }

  /* ── Wiring. ──────────────────────────────────────────────────────────── */

  function swap() {
    return setWebfont(!loaded);
  }

  function stopLoop() {
    if (looping === null) return;
    clearInterval(looping);
    looping = null;
    document.getElementById('loop').setAttribute('aria-pressed', 'false');
  }

  document.getElementById('swap').addEventListener('click', function () {
    stopLoop();
    swap();
  });

  document.getElementById('loop').addEventListener('click', function () {
    if (looping !== null) return stopLoop();
    this.setAttribute('aria-pressed', 'true');
    looping = setInterval(swap, 1400);
  });

  document.addEventListener('keydown', function (event) {
    if (event.key !== 's' && event.key !== 'S') return;
    if (/^(input|textarea)$/i.test(event.target.tagName)) return;
    event.preventDefault();
    stopLoop();
    swap();
  });

  /* ── The run. ─────────────────────────────────────────────────────────── */

  if (stylesheetMissing()) {
    document.getElementById('missing-css').hidden = false;
    return;
  }

  buildFaces();

  data.families.forEach(function (family) {
    var found = resolvedFallback(family);
    var node = document.getElementById('meta-' + family.id);
    node.textContent = found
      ? 'On this machine the fallback resolves to ' + found + '.'
      : 'None of the fallback faces resolve on this machine, so the numbers below measure your default ' + family.category + ' instead.';
  });

  settled()
    .then(function () {
      var fallbackState = measure();
      return setWebfont(true).then(settled).then(function () {
        var webfontState = measure();
        var merged = {};
        Object.keys(fallbackState).forEach(function (key) {
          merged[key + ':width'] = { fallback: fallbackState[key].width, webfont: webfontState[key].width };
          merged[key + ':height'] = { fallback: fallbackState[key].height, webfont: webfontState[key].height };
        });
        fill(merged);

        // Freeze each box at its pre-swap size, so the dashed outline is the
        // shift itself once the webfont is showing.
        document.querySelectorAll('[data-specimen]').forEach(function (node) {
          node.style.setProperty('--ui-ghost', fallbackState[node.dataset.specimen].height + 'px');
        });
      });
    })
    .catch(function (error) {
      var box = document.getElementById('font-error');
      box.hidden = false;
      box.querySelector('code').textContent = String(error && error.message ? error.message : error);
    });
})();
`;
