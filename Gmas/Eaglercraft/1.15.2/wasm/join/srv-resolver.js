/*
 * Browser DNS SRV lookup for Minecraft (from the Eagler 26.4 web client, unchanged).
 *
 * The Java client opens Wisp/TCP streams itself, so Java's desktop-only
 * javax.naming SRV resolver never runs in the browser. This file resolves
 * _minecraft._tcp.<host> with DNS-over-HTTPS JSON. Cloudflare and Google both
 * allow browser CORS; if the direct fetch is blocked or fails, the same query
 * is retried through the Wisp (Epoxy) transport.
 */
(function () {
    "use strict";

    var cache = Object.create(null);
    var DNS_TIMEOUT_MS = 3000;

    function cleanHost(host) {
        if (typeof host !== "string") {
            return "";
        }
        var h = host.trim().toLowerCase();
        if (h.charAt(h.length - 1) === ".") {
            h = h.substring(0, h.length - 1);
        }
        return h;
    }

    function isIpLiteral(h) {
        return h.indexOf(":") >= 0 || h.indexOf("[") >= 0 || /^[0-9.]+$/.test(h);
    }

    // Pick the SRV answer with the lowest priority, then the highest weight.
    function parseAnswer(json) {
        var answers = json && json.Answer;
        if (!answers || !answers.length) {
            return null;
        }
        var best = null;
        for (var i = 0; i < answers.length; i++) {
            var a = answers[i];
            if (!a || a.type !== 33 || typeof a.data !== "string") {
                continue;
            }
            var parts = a.data.trim().split(/\s+/);
            if (parts.length < 4) {
                continue;
            }
            var pri = parseInt(parts[0], 10);
            var weight = parseInt(parts[1], 10);
            var port = parseInt(parts[2], 10);
            var target = parts[3];
            if (!(port > 0 && port < 65536) || !target) {
                continue;
            }
            if (target.charAt(target.length - 1) === ".") {
                target = target.substring(0, target.length - 1);
            }
            if (!target || target === ".") {
                continue;
            }
            if (best === null || pri < best.pri || (pri === best.pri && weight > best.weight)) {
                best = { pri: pri, weight: weight, address: target + ":" + port };
            }
        }
        return best ? best.address : null;
    }

    function directJson(url, accept) {
        try {
            return fetch(url, {
                method: "GET",
                headers: { Accept: accept },
                credentials: "omit",
                cache: "no-store"
            }).then(function (res) {
                return res && res.ok ? res.json() : null;
            });
        } catch (e) {
            return Promise.reject(e);
        }
    }

    function wispJson(url) {
        var a = globalThis.__eaglerAccount;
        if (!a) {
            return Promise.reject(new Error("Wisp fetch unavailable"));
        }
        return a.fetchJson(url);
    }

    // A usable DoH reply is NOERROR (0) or NXDOMAIN (3); anything else, or a
    // failed request, moves on to the next provider.
    function usable(json) {
        return json && (json.Status === 0 || json.Status === 3) ? json : null;
    }

    function query(host) {
        var name = encodeURIComponent("_minecraft._tcp." + host);
        var cf = "https://cloudflare-dns.com/dns-query?name=" + name + "&type=SRV";
        var google = "https://dns.google/resolve?name=" + name + "&type=SRV";
        var attempts = [
            function () { return directJson(cf, "application/dns-json"); },
            function () { return directJson(google, "application/json"); },
            function () { return wispJson(cf); },
            function () { return wispJson(google); }
        ];
        function next(i) {
            if (i >= attempts.length) {
                return Promise.resolve(null);
            }
            return Promise.resolve().then(attempts[i]).then(usable, function () {
                return null;
            }).then(function (json) {
                return json || next(i + 1);
            });
        }
        return next(0);
    }

    /**
     * resolve(host, callback): callback receives "target:port" or null.
     * DNS answers (including "no record") are cached for this session per host;
     * timeouts and failed lookups are not, so a later attempt can retry.
     */
    function resolve(host, callback) {
        var h = cleanHost(host);
        if (!h || isIpLiteral(h) || h === "localhost" || /\.(localhost|local)$/.test(h)) {
            callback(null);
            return;
        }
        if (Object.prototype.hasOwnProperty.call(cache, h)) {
            callback(cache[h]);
            return;
        }
        var done = false;
        var timer = setTimeout(function () {
            finish(null);
        }, DNS_TIMEOUT_MS);
        function finish(value) {
            if (done) {
                return;
            }
            done = true;
            clearTimeout(timer);
            callback(value);
        }
        query(h).then(function (json) {
            var address = parseAnswer(json);
            if (json) {
                cache[h] = address;
            }
            finish(address);
        }, function () {
            finish(null);
        });
    }

    globalThis.__eaglerResolveSrv = resolve;
})();
