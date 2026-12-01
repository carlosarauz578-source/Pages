/* INSHADEN — TikTok Pixel tracking only. No visual or layout changes. */
(function () {
  var pixelId = 'DC6DTBJC77UE3V3A9FBG';
  !function (w, d, t) {
    w.TiktokAnalyticsObject = t;
    var ttq = w[t] = w[t] || [];
    ttq.methods = ['page', 'track', 'identify', 'instances', 'debug', 'on', 'off', 'once', 'ready', 'alias', 'group', 'enableCookie', 'disableCookie', 'holdConsent', 'revokeConsent', 'grantConsent'];
    ttq.setAndDefer = function (obj, method) {
      obj[method] = function () { obj.push([method].concat(Array.prototype.slice.call(arguments, 0))); };
    };
    for (var i = 0; i < ttq.methods.length; i++) ttq.setAndDefer(ttq, ttq.methods[i]);
    ttq.instance = function (name) {
      var instance = ttq._i[name] || [];
      for (var j = 0; j < ttq.methods.length; j++) ttq.setAndDefer(instance, ttq.methods[j]);
      return instance;
    };
    ttq.load = function (id, options) {
      var src = 'https://analytics.tiktok.com/i18n/pixel/events.js';
      ttq._i = ttq._i || {};
      ttq._i[id] = [];
      ttq._i[id]._u = src;
      ttq._t = ttq._t || {};
      ttq._t[id] = +new Date();
      ttq._o = ttq._o || {};
      ttq._o[id] = options || {};
      var script = d.createElement('script');
      script.type = 'text/javascript';
      script.async = true;
      script.src = src + '?sdkid=' + id + '&lib=' + t;
      var first = d.getElementsByTagName('script')[0];
      first.parentNode.insertBefore(script, first);
    };
    ttq.load(pixelId);
    ttq.page();
  }(window, document, 'ttq');

  if (window.location.pathname.indexOf('/products/') !== -1) {
    window.ttq.track('ViewContent', {
      content_type: 'product',
      content_name: document.title
    });
  }

  document.addEventListener('click', function (event) {
    var link = event.target && event.target.closest ? event.target.closest('a[href]') : null;
    if (!link) return;
    var destination;
    try { destination = new URL(link.href, window.location.href); }
    catch (error) { return; }
    if ((destination.protocol === 'http:' || destination.protocol === 'https:') &&
        destination.hostname !== window.location.hostname) {
      window.ttq.track('ClickButton', {
        content_type: 'product',
        content_name: (link.innerText || link.getAttribute('aria-label') || document.title).trim().slice(0, 100),
        destination_url: destination.href
      });
    }
  }, true);
})();
