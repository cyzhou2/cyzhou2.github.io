/* 配色切换：自动 / 黑 / 白，选择存在 localStorage。
   页面 <head> 里有一小段内联脚本先落好 data-theme，避免刷新时闪一下。 */
(function () {
  var KEY = "portal.theme";
  var root = document.documentElement;
  var btn = document.getElementById("themeBtn");
  var label = document.getElementById("themeLabel");
  var mq = window.matchMedia ? window.matchMedia("(prefers-color-scheme: light)") : null;
  var mode = "auto";
  var NAMES = { auto: "自动", dark: "黑", light: "白" };

  function resolve(m) {
    if (m === "dark" || m === "light") return m;
    return mq && mq.matches ? "light" : "dark";
  }

  function apply(m, save) {
    mode = m === "dark" || m === "light" ? m : "auto";
    root.setAttribute("data-theme", resolve(mode));
    if (label) label.textContent = NAMES[mode];
    if (btn) {
      btn.setAttribute("title", "配色：" + NAMES[mode] + "（点击切换）");
      btn.setAttribute("aria-label", "切换配色，当前：" + NAMES[mode]);
    }
    if (save) {
      try {
        localStorage.setItem(KEY, mode);
      } catch (e) {}
    }
  }

  try {
    var saved = localStorage.getItem(KEY);
    if (saved === "dark" || saved === "light" || saved === "auto") mode = saved;
  } catch (e) {}

  apply(mode, false);

  var order = ["auto", "dark", "light"];
  if (btn) {
    btn.addEventListener("click", function () {
      apply(order[(order.indexOf(mode) + 1) % order.length], true);
    });
  }

  if (mq) {
    var onChange = function () {
      if (mode === "auto") apply("auto", false);
    };
    if (mq.addEventListener) mq.addEventListener("change", onChange);
    else if (mq.addListener) mq.addListener(onChange);
  }
})();
