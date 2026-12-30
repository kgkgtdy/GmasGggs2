/*
 * Microsoft account sign-in and HTTPS over Wisp, shared by all versions of an origin.
 * From the 26.4 client; the store and the calls it uses are unchanged.
 *
 * The browser cannot call the Microsoft, Xbox or Minecraft services itself (no
 * CORS), so those requests are made over TLS through the configured Wisp server
 * with the Epoxy library (epoxy-tls.js / epoxy-tls.wasm, AGPL-3.0, unmodified,
 * loaded only when first needed). The user interface is native client screens;
 * this file has none.
 *
 * Credentials: the user signs in on Microsoft's own page (device-code flow).
 * Tokens stay inside this closure and localStorage. Only account names, the
 * profile id and the one-time user code are handed to Java. Tokens are never
 * logged, put in a URL or put in an error message.
 */
(function () {
    "use strict";

    // Microsoft application (client) id of the sign-in: inherited from Wispcraft, not our own
    // registration. This is the only place that names it.
    var CLIENT_ID = "c36a9fb6-4f2a-41ff-90bd-ae7cc92031eb";
    // A page may set these before this file loads. There is no default Wisp server.
    var options = window.__eaglerJoinOptions || {};
    var STORE_KEY = "eagler_accounts_v1";
    var WISP_KEY = "eagler_wisp_url";
    var GAME_WISP_KEY = "_eaglercraftX.wisp.settings.v1";
    var STEP_TIMEOUT_MS = 20000;

    var script = document.currentScript;
    var baseURL = script && script.src ? script.src : location.href;
    var version = new URL(baseURL).search;
    var nativeFetch = window.fetch.bind(window);

    // ---- Wisp endpoint --------------------------------------------------------

    function normalizeWisp(value) {
        if (typeof value !== "string" || !value.trim()) return null;
        var v = value.trim().replace(/^https:\/\//i, "wss://").replace(/^http:\/\//i, "ws://");
        try {
            var url = new URL(v);
            if ((url.protocol !== "ws:" && url.protocol !== "wss:") || !url.hostname
                    || url.username || url.password) {
                return null;
            }
            url.hash = "";
            if (url.pathname.charAt(url.pathname.length - 1) !== "/") url.pathname += "/";
            return url.href;
        } catch (e) {
            return null;
        }
    }

    function readStorage(key) {
        try { return localStorage.getItem(key); } catch (e) { return null; }
    }

    // Endpoint used when the player has not saved one in Wisp Settings.
    // The shared setting, else the one saved by the Wisp Settings of 26.x (base64 JSON), which
    // is only read here. Null when none is set.
    function wispURL() {
        var url = normalizeWisp(readStorage(WISP_KEY));
        if (url) return url;
        try {
            var saved = readStorage(GAME_WISP_KEY);
            url = saved ? normalizeWisp(JSON.parse(atob(saved)).url) : null;
        } catch (e) {}
        return url || normalizeWisp(options.defaultWisp);
    }

    // Returns null when saved, else the reason. An empty address clears the setting.
    function setWispURL(value) {
        value = typeof value === "string" ? value.trim() : "";
        var url = null;
        if (value) {
            if (value.length > 512) return "This address is too long.";
            url = normalizeWisp(value.indexOf("://") < 0 ? "wss://" + value : value);
            if (!url) return "This is not a Wisp server address. It starts with wss:// or ws://.";
        }
        try {
            if (url) localStorage.setItem(WISP_KEY, url); else localStorage.removeItem(WISP_KEY);
        } catch (e) {
            return "The browser does not let this page save settings.";
        }
        epoxyClient = null;
        return null;
    }

    // ---- HTTPS over Wisp (Epoxy) ----------------------------------------------

    var epoxyModule = null;
    var epoxyClient = null;
    var epoxyClientURL = "";

    function loadEpoxy() {
        if (!epoxyModule) {
            epoxyModule = import(new URL("epoxy-tls.js" + version, baseURL).href).then(function (m) {
                return m.default({ module_or_path: new URL("epoxy-tls.wasm" + version, baseURL) })
                    .then(function () { return m; });
            });
            epoxyModule.catch(function () { epoxyModule = null; });
        }
        return epoxyModule;
    }

    // The write side of the relay socket. Epoxy (2.1.20-1) keeps the lock that all requests of
    // a connection share while a flush is pending, and its TLS handshake does not come back to
    // such a flush: a second request, and with it all reading, then waits forever. The promises
    // of a real WritableStream always settle a moment later, so this stands in for one and
    // settles at once, which is also the truth: WebSocket.send() only queues.
    function immediateWriter(ws) {
        function settled(error) {
            return { then: function (resolve, reject) {
                if (error) reject(error); else resolve();
            } };
        }
        function close() {
            ws.close();
            return settled();
        }
        var writer = {
            ready: settled(),
            closed: new Promise(function () {}),
            desiredSize: 1,
            write: function (chunk) {
                if (ws.readyState !== WebSocket.OPEN) return settled(new Error("Wisp connection closed"));
                try {
                    ws.send(chunk);
                } catch (e) {
                    return settled(e);
                }
                return settled();
            },
            close: close,
            abort: close,
            releaseLock: function () {}
        };
        return { locked: false, getWriter: function () { return writer; }, close: close, abort: close };
    }

    // The relay socket, handed to Epoxy as a pair of streams. Epoxy's own WebSocket
    // code frees its handlers on a failed connection's "error" event but leaves them on
    // the socket, so the "close" event that follows throws "closure invoked after being
    // dropped" as an uncaught error. Handlers that live here cannot be freed early.
    function wispTransport(url) {
        return new Promise(function (resolve, reject) {
            var ws = new WebSocket(url);
            ws.binaryType = "arraybuffer";
            var source;
            var ended = false;
            var timer = setTimeout(function () { ws.close(); }, STEP_TIMEOUT_MS);
            var read = new ReadableStream({
                start: function (controller) { source = controller; },
                cancel: function () { ended = true; ws.close(); }
            });
            var write = immediateWriter(ws);
            ws.onopen = function () {
                clearTimeout(timer);
                resolve({ read: read, write: write });
            };
            ws.onmessage = function (event) {
                if (!ended && event.data instanceof ArrayBuffer) source.enqueue(event.data);
            };
            // Follows every failure too, and an open connection has already resolved.
            ws.onclose = function () {
                clearTimeout(timer);
                if (!ended) {
                    ended = true;
                    source.close();
                }
                reject(new Error("Wisp connection failed"));
            };
        });
    }

    function wispFetch(url, init) {
        return loadEpoxy().then(function (m) {
            var target = wispURL();
            if (!target) throw fail("no_wisp", "Set a Wisp server first.");
            if (!epoxyClient || epoxyClientURL !== target) {
                var options = new m.EpoxyClientOptions();
                options.wisp_v2 = false;
                options.udp_extension_required = false;
                epoxyClient = new m.EpoxyClient(function () { return wispTransport(target); }, options);
                epoxyClientURL = target;
            }
            var client = epoxyClient;
            return client.fetch(url, init || {}).catch(function (e) {
                // Do not keep a client whose Wisp connection may be dead.
                if (epoxyClient === client) epoxyClient = null;
                throw e;
            });
        });
    }

    // ---- errors ---------------------------------------------------------------

    // Every failure is a code plus a fixed message: nothing from a request or a
    // response body can end up in the UI or the console.
    function fail(code, message) {
        var e = new Error(message);
        e.code = code;
        return e;
    }

    function timeout(promise) {
        return new Promise(function (resolve, reject) {
            var timer = setTimeout(function () {
                epoxyClient = null;
                reject(fail("timeout", "Timed out. Check the Wisp server and try again."));
            }, STEP_TIMEOUT_MS);
            promise.then(function (v) { clearTimeout(timer); resolve(v); },
                function (e) { clearTimeout(timer); reject(e); });
        });
    }

    // Resolves {status, json}; json is null when the body is not JSON.
    function request(url, init) {
        return timeout(wispFetch(url, init).then(function (res) {
            return res.text().then(function (text) {
                var json = null;
                try { json = JSON.parse(text); } catch (e) {}
                return { status: res.status, json: json };
            });
        })).catch(function (e) {
            if (e && e.code) throw e;
            throw fail("unreachable", "Could not connect. Check the Wisp server and try again.");
        });
    }

    function postForm(url, fields) {
        return request(url, {
            method: "POST",
            headers: { "Content-Type": "application/x-www-form-urlencoded" },
            body: new URLSearchParams(fields).toString()
        });
    }

    function postJson(url, value) {
        return request(url, {
            method: "POST",
            headers: { "Content-Type": "application/json", "Accept": "application/json" },
            body: JSON.stringify(value)
        });
    }

    // ---- Microsoft -> Xbox -> XSTS -> Minecraft -------------------------------

    var XSTS_ERRORS = {
        2148916227: "This account is banned from Xbox.",
        2148916233: "This Microsoft account has no Xbox profile. Create one, then sign in again.",
        2148916235: "Xbox Live is not available in this account's country.",
        2148916236: "This account needs adult verification on xbox.com.",
        2148916237: "This account needs adult verification on xbox.com.",
        2148916238: "This is a child account. An adult must add it to a Microsoft family."
    };

    function refused(step, status) {
        return fail(status === 429 ? "rate_limited" : "expired", status === 429
            ? "Too many sign-in requests. Wait a minute and try again."
            : step + " refused the sign-in (HTTP " + Number(status) + ").");
    }

    function minecraftToken(msToken) {
        return postJson("https://user.auth.xboxlive.com/user/authenticate", {
            Properties: { AuthMethod: "RPS", SiteName: "user.auth.xboxlive.com", RpsTicket: "d=" + msToken },
            RelyingParty: "http://auth.xboxlive.com",
            TokenType: "JWT"
        }).then(function (r) {
            if (r.status !== 200 || !r.json || !r.json.Token) throw refused("Xbox Live", r.status);
            return postJson("https://xsts.auth.xboxlive.com/xsts/authorize", {
                Properties: { SandboxId: "RETAIL", UserTokens: [r.json.Token] },
                RelyingParty: "rp://api.minecraftservices.com/",
                TokenType: "JWT"
            });
        }).then(function (r) {
            if (r.json && r.json.XErr) {
                throw fail("xbox", XSTS_ERRORS[r.json.XErr] || "Xbox error " + Number(r.json.XErr) + ".");
            }
            var hash;
            try { hash = r.json.DisplayClaims.xui[0].uhs; } catch (e) {}
            if (r.status !== 200 || !r.json.Token || !hash) throw refused("Xbox security", r.status);
            return postJson("https://api.minecraftservices.com/authentication/login_with_xbox",
                { identityToken: "XBL3.0 x=" + hash + ";" + r.json.Token });
        }).then(function (r) {
            if (r.status !== 200 || !r.json || !r.json.access_token) throw refused("Minecraft", r.status);
            return r.json.access_token;
        });
    }

    function minecraftProfile(mcToken) {
        return request("https://api.minecraftservices.com/minecraft/profile",
            { headers: { "Authorization": "Bearer " + mcToken } }).then(function (r) {
            if (r.status === 401 || r.status === 403) {
                throw fail("expired", "Your sign-in has expired. Sign in again.");
            }
            if (r.status === 404) {
                throw fail("no_profile", "This account has no Minecraft: Java Edition profile.");
            }
            var id = r.json && typeof r.json.id === "string" ? r.json.id.replace(/-/g, "").toLowerCase() : "";
            var name = r.json ? r.json.name : null;
            if (r.status !== 200 || !/^[0-9a-f]{32}$/.test(id)
                    || typeof name !== "string" || !/^[A-Za-z0-9_]{1,16}$/.test(name)) {
                throw fail("unreachable", "Minecraft services did not return a profile. Try again later.");
            }
            return { id: id, name: name };
        });
    }

    // ---- account store --------------------------------------------------------

    function readStore() {
        var store = null;
        try { store = JSON.parse(readStorage(STORE_KEY)); } catch (e) {}
        if (!store || !Array.isArray(store.accounts)) store = { active: null, accounts: [] };
        return store;
    }

    function writeStore(store) {
        try { localStorage.setItem(STORE_KEY, JSON.stringify(store)); } catch (e) {}
    }

    function find(store, name) {
        for (var i = 0; i < store.accounts.length; ++i) {
            if (store.accounts[i].name === name) return store.accounts[i];
        }
        return null;
    }

    function activeAccount() {
        var store = readStore();
        return store.active === null ? null : find(store, store.active);
    }

    // Replace (by profile id, else by name) or append, keeping the other accounts.
    function saveAccount(account, previousName, makeActive) {
        var store = readStore();
        var index = -1;
        for (var i = 0; i < store.accounts.length; ++i) {
            var a = store.accounts[i];
            if ((a.id && a.id === account.id) || a.name === account.name || a.name === previousName) {
                index = i;
                break;
            }
        }
        if (index < 0) store.accounts.push(account);
        else store.accounts[index] = account;
        if (makeActive || store.active === previousName) store.active = account.name;
        writeStore(store);
    }

    // One-time import of the accounts Wispcraft kept, so players stay signed in.
    function migrate() {
        try {
            var url = normalizeWisp(localStorage.getItem("wispcraft_wispurl"));
            if (url && !localStorage.getItem(WISP_KEY)) localStorage.setItem(WISP_KEY, url);
            var raw = localStorage.getItem("wispcraft_accounts");
            if (raw !== null && localStorage.getItem(STORE_KEY) === null) {
                var accounts = JSON.parse(raw).filter(function (a) {
                    return a && typeof a.username === "string" && typeof a.token === "string";
                }).map(function (a) {
                    return { name: a.username, id: null, mc: a.token, ms: typeof a.ms === "string" ? a.ms : "" };
                });
                var last = localStorage.getItem("wispcraft_last_used_account");
                var store = { active: null, accounts: accounts };
                if (find(store, last)) store.active = last;
                localStorage.setItem(STORE_KEY, JSON.stringify(store));
            }
            // Only drop the old copies once the new store exists.
            if (localStorage.getItem(STORE_KEY) !== null) {
                localStorage.removeItem("wispcraft_accounts");
                localStorage.removeItem("wispcraft_last_used_account");
            }
            localStorage.removeItem("wispcraft_wispurl");
        } catch (e) {
            console.warn("[account] could not import the previous account list");
        }
    }

    // ---- device-code sign-in --------------------------------------------------

    // phase: "idle" | "starting" | "code" | "working"
    var login = { phase: "idle", code: "", url: "", error: "" };
    var attempt = 0;

    function cancelSignIn() {
        ++attempt;
        login = { phase: "idle", code: "", url: "", error: "" };
    }

    function startSignIn() {
        cancelSignIn();
        var mine = attempt;
        login.phase = "starting";
        var tokenURL = "https://login.microsoftonline.com/consumers/oauth2/v2.0/token";
        function check() {
            if (mine !== attempt) throw fail("cancelled", "Cancelled.");
        }
        function poll(deviceCode, interval, deadline, errors) {
            return new Promise(function (resolve) { setTimeout(resolve, interval * 1000); }).then(function () {
                check();
                if (Date.now() > deadline) throw fail("timeout", "The code expired. Start the sign-in again.");
                return postForm(tokenURL, {
                    client_id: CLIENT_ID,
                    grant_type: "urn:ietf:params:oauth:grant-type:device_code",
                    device_code: deviceCode
                }).then(function (r) {
                    check();
                    var body = r.json || {};
                    if (body.access_token) return body.access_token;
                    if (body.error === "authorization_pending") return poll(deviceCode, interval, deadline, 0);
                    if (body.error === "slow_down") return poll(deviceCode, interval + 5, deadline, 0);
                    if (body.error === "authorization_declined") {
                        throw fail("declined", "Sign-in was declined on Microsoft's page.");
                    }
                    if (body.error === "expired_token") {
                        throw fail("timeout", "The code expired. Start the sign-in again.");
                    }
                    throw refused("Microsoft", r.status);
                }, function (e) {
                    check();
                    if (errors >= 4) throw e;
                    return poll(deviceCode, interval, deadline, errors + 1);
                });
            });
        }
        var msToken;
        var mcToken;
        postForm("https://login.microsoftonline.com/consumers/oauth2/v2.0/devicecode", {
            client_id: CLIENT_ID,
            scope: "XboxLive.signin offline_access"
        }).then(function (r) {
            check();
            var body = r.json || {};
            if (r.status !== 200 || !body.device_code || !/^[A-Za-z0-9-]{4,20}$/.test(body.user_code)) {
                throw refused("Microsoft", r.status);
            }
            login.phase = "code";
            login.code = body.user_code;
            login.url = "https://microsoft.com/link?otc=" + encodeURIComponent(body.user_code);
            return poll(body.device_code, Math.max(1, Number(body.interval) || 5),
                Date.now() + (Number(body.expires_in) || 900) * 1000, 0);
        }).then(function (token) {
            check();
            login.phase = "working";
            msToken = token;
            return minecraftToken(msToken);
        }).then(function (token) {
            check();
            mcToken = token;
            return minecraftProfile(mcToken);
        }).then(function (profile) {
            check();
            saveAccount({ name: profile.name, id: profile.id, mc: mcToken, ms: msToken }, profile.name, true);
            login = { phase: "idle", code: "", url: "", error: "" };
        }).catch(function (e) {
            if (mine !== attempt) return;
            login = { phase: "idle", code: "", url: "",
                error: e && e.code ? e.message : "Sign-in failed. Try again." };
        });
    }

    // ---- joining a server -----------------------------------------------------

    // The profile verified for the current connection, with the token it was
    // verified with. The join is refused if the selected account or its token is
    // no longer the same.
    var prepared = null;

    // Checks the selected account with Minecraft services; a new Minecraft token is fetched while
    // the Microsoft one is still good. Resolves {id, name, token}.
    function verify(account) {
        var token = account.mc;
        return minecraftProfile(token).catch(function (e) {
            if (e.code !== "expired" || !account.ms) throw e;
            return minecraftToken(account.ms).then(function (fresh) {
                token = fresh;
                return minecraftProfile(token);
            }, function (refreshError) {
                throw refreshError.code === "expired" || refreshError.code === "xbox" ? e : refreshError;
            });
        }).then(function (p) {
            var current = activeAccount();
            if (!current || current.name !== account.name || current.mc !== account.mc) {
                throw fail("changed", "The selected account changed. Reconnect.");
            }
            saveAccount({ name: p.name, id: p.id, mc: token, ms: account.ms }, account.name, false);
            return { id: p.id, name: p.name, token: token };
        });
    }

    function profile(callback) {
        prepared = null;
        var account = activeAccount();
        if (!account) {
            callback(JSON.stringify({ status: "signed_out" }));
            return;
        }
        verify(account).then(function (p) {
            prepared = { id: p.id, token: p.token };
            callback(JSON.stringify({ status: "ready", id: p.id, name: p.name }));
        }).catch(function (e) {
            callback(JSON.stringify({ status: e && e.code ? e.code : "unreachable" }));
        });
    }

    var JOIN_REFUSALS = {
        InsufficientPrivilegesException: "Multiplayer is disabled for this Microsoft account. Check your Xbox privacy settings.",
        UserBannedException: "This account is banned from online play.",
        ForbiddenOperationException: "Your sign-in has expired. Sign in again."
    };

    // Resolves when the session service accepted the join of this profile.
    function sessionJoin(verified, digest) {
        function sameAccount() {
            var account = activeAccount();
            return !!account && account.mc === verified.token;
        }
        return postJson("https://sessionserver.mojang.com/session/minecraft/join",
            { accessToken: verified.token, selectedProfile: verified.id, serverId: digest }).then(function (r) {
            if (!sameAccount()) {
                throw fail("changed", "The selected account changed during authentication. Reconnect.");
            }
            if (r.status === 204 || r.status === 200) return;
            if (r.status === 401 || r.status === 403) {
                throw fail("refused", (r.json && Object.prototype.hasOwnProperty.call(JOIN_REFUSALS, r.json.error)
                    && JOIN_REFUSALS[r.json.error]) || "Minecraft rejected this session. Sign in again.");
            }
            if (r.status === 429) throw fail("refused", "Too many login attempts. Wait a minute and reconnect.");
            throw fail("refused", "Minecraft session authentication failed (HTTP " + Number(r.status) + "). Try again later.");
        }, function (e) {
            throw fail("unreachable", e.code === "timeout"
                ? "Minecraft session authentication timed out. Check the Wisp server and reconnect."
                : "Could not reach Minecraft session authentication. Check the Wisp server and reconnect.");
        });
    }

    // 26.x: callback(null) when the session service accepted the join, else a message.
    function join(uuid, digest, callback) {
        lastTicket = 0;
        var verified = prepared;
        prepared = null;
        uuid = typeof uuid === "string" ? uuid.replace(/-/g, "").toLowerCase() : "";
        // 26.4 digest: 25 bytes in Base32hex.
        if (!/^[0-9a-f]{32}$/.test(uuid) || typeof digest !== "string" || !/^[0-9A-V]{40}$/.test(digest)) {
            callback("Invalid Minecraft session join request.");
            return;
        }
        var account = activeAccount();
        if (!verified || verified.id !== uuid || !account || account.mc !== verified.token) {
            callback("The selected account changed or is not ready. Reconnect after signing in.");
            return;
        }
        sessionJoin(verified, digest).then(function () {
            joined(uuid, verified.token, callback);
        }, function (e) { callback(e.message); });
    }

    // eagler-join.js, for the SHA-1 server hash of 1.3 to 1.20.4, which it computed from the key
    // exchange of one stream. name: the account that stream logged in with. Resolves, or rejects
    // with a message for the player.
    function joinWithHash(name, hash) {
        var account = activeAccount();
        if (!account || account.name !== name) {
            return Promise.reject(fail("changed", "The selected account changed. Reconnect."));
        }
        if (!/^-?[0-9a-f]{1,40}$/.test(hash)) return Promise.reject(fail("bad_hash", "Invalid server hash."));
        return verify(account).then(function (verified) {
            if (verified.name !== name) {
                throw fail("changed", "This account has a new name: " + verified.name + ". Reconnect.");
            }
            return sessionJoin(verified, hash);
        });
    }

    // ---- chat signing ---------------------------------------------------------

    // Every accepted join gets a ticket naming the account and token it was made
    // with. A signing key is only ever handed to the connection holding the ticket
    // of the same account. The private key is imported as a non-extractable
    // WebCrypto key and is never stored; Java only holds a number naming it.
    var joins = new Map();          // ticket -> {id, token}
    var ticketCount = 0;
    var lastTicket = 0;
    var certificates = new Map();   // profile id -> {record, pending}
    var signers = new Map();        // handle -> {id, key}
    var handleCount = 0;
    var servicesKeys = { list: "", at: 0, pending: null };

    function joined(id, token, callback) {
        var ticket = ++ticketCount;
        var join = { id: id, token: token };
        joins.set(ticket, join);
        lastTicket = ticket;
        // Neither step can fail the join. The public keys are wanted before the
        // player list arrives, so give them a moment; the certificate can follow.
        certificate(join);
        var done = false;
        function finish() {
            if (done) return;
            done = true;
            callback(null);
        }
        setTimeout(finish, 8000);
        loadServicesKeys().then(finish, finish);
    }

    function base64ToBytes(text) {
        var raw = atob(text);
        var bytes = new Uint8Array(raw.length);
        for (var i = 0; i < raw.length; ++i) bytes[i] = raw.charCodeAt(i);
        return bytes;
    }

    function bytesToBase64(bytes) {
        var raw = "";
        for (var i = 0; i < bytes.length; ++i) raw += String.fromCharCode(bytes[i]);
        return btoa(raw);
    }

    function pemBody(pem) {
        var body = typeof pem === "string" ? pem.replace(/-----[^-]+-----/g, "").replace(/\s+/g, "") : "";
        if (!/^[A-Za-z0-9+\/]+={0,2}$/.test(body)) throw fail("bad_certificate", "Malformed certificate.");
        return body;
    }

    function loadServicesKeys() {
        if (servicesKeys.list && Date.now() - servicesKeys.at < 86400000) return Promise.resolve();
        if (!servicesKeys.pending) {
            servicesKeys.pending = request("https://api.minecraftservices.com/publickeys",
                { headers: { "Accept": "application/json" } }).then(function (r) {
                if (r.status !== 200 || !r.json || !Array.isArray(r.json.playerCertificateKeys)) {
                    throw fail("unreachable", "No public keys.");
                }
                servicesKeys.list = r.json.playerCertificateKeys.map(function (k) {
                    return pemBody(k.publicKey);
                }).join(",");
                servicesKeys.at = Date.now();
            }).catch(function (e) {
                console.warn("[account] could not load the chat verification keys: " + ((e && e.code) || "error"));
            }).then(function () { servicesKeys.pending = null; });
        }
        return servicesKeys.pending;
    }

    // A newer Minecraft token for the same account, for a certificate refresh in a
    // long session.
    function newerToken(join) {
        var account = null;
        readStore().accounts.forEach(function (a) { if (a.id === join.id) account = a; });
        if (!account) return Promise.reject(fail("expired", "Signed out."));
        if (account.mc !== join.token) return Promise.resolve(account.mc);
        if (!account.ms) return Promise.reject(fail("expired", "Sign-in expired."));
        return minecraftToken(account.ms).then(function (token) {
            return minecraftProfile(token).then(function (p) {
                if (p.id !== join.id) throw fail("changed", "Different account.");
                if (!find(readStore(), account.name)) throw fail("expired", "Signed out.");
                saveAccount({ name: p.name, id: p.id, mc: token, ms: account.ms }, account.name, false);
                return token;
            });
        });
    }

    function fetchCertificate(join) {
        function post(token) {
            return request("https://api.minecraftservices.com/player/certificates", {
                method: "POST",
                headers: { "Authorization": "Bearer " + token, "Content-Type": "application/json",
                    "Accept": "application/json" },
                body: ""
            });
        }
        return post(join.token).then(function (r) {
            if (r.status !== 401) return r;
            return newerToken(join).then(function (token) {
                join.token = token;
                return post(token);
            });
        }).then(function (r) {
            var j = r.json;
            if (r.status !== 200 || !j || !j.keyPair) throw fail("http_" + Number(r.status), "No certificate.");
            var publicKey = pemBody(j.keyPair.publicKey);
            var signature = pemBody(j.publicKeySignatureV2);
            var expiresAt = Date.parse(j.expiresAt);
            var refreshedAfter = Date.parse(j.refreshedAfter);
            if (!isFinite(expiresAt) || !isFinite(refreshedAfter)) {
                throw fail("bad_certificate", "Malformed certificate.");
            }
            var der = base64ToBytes(pemBody(j.keyPair.privateKey));
            return crypto.subtle.importKey("pkcs8", der, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
                false, ["sign"]).then(function (key) {
                der.fill(0);
                var handle = ++handleCount;
                signers.set(handle, { id: join.id, key: key });
                return { handle: handle, publicKey: publicKey, signature: signature,
                    expiresAt: expiresAt, refreshedAfter: refreshedAfter };
            });
        });
    }

    // The current certificate of the joined account; an older one if a refresh
    // fails, null if there is none.
    function certificate(join) {
        var entry = certificates.get(join.id);
        if (!entry) certificates.set(join.id, entry = { record: null, pending: null });
        if (entry.record && Date.now() < entry.record.refreshedAfter) return Promise.resolve(entry.record);
        if (!entry.pending) {
            entry.pending = fetchCertificate(join).then(function (record) {
                entry.record = record;
            }).catch(function (e) {
                // Fixed codes only: nothing from the response reaches the console.
                console.warn("[account] no chat signing key: " + ((e && e.code) || "error"));
            }).then(function () {
                entry.pending = null;
                return entry.record;
            });
        }
        return entry.pending;
    }

    // callback("handle|publicKey|keySignature|expiresAt|refreshedAfter"), or "".
    function chatKey(ticket, uuid, callback) {
        var join = joins.get(ticket);
        uuid = typeof uuid === "string" ? uuid.replace(/-/g, "").toLowerCase() : "";
        if (!join || join.id !== uuid) {
            callback("");
            return;
        }
        certificate(join).then(function (r) {
            callback(r ? [r.handle, r.publicKey, r.signature, r.expiresAt, r.refreshedAfter].join("|") : "");
        });
    }

    // callback(base64 signature), or "" when the key is gone or signing failed.
    function sign(handle, payload, callback) {
        var signer = signers.get(handle);
        if (!signer) {
            callback("");
            return;
        }
        crypto.subtle.sign("RSASSA-PKCS1-v1_5", signer.key, base64ToBytes(payload)).then(function (s) {
            callback(bytesToBase64(new Uint8Array(s)));
        }, function () { callback(""); });
    }

    function forgetKeys(id) {
        certificates.delete(id);
        signers.forEach(function (s, handle) { if (s.id === id) signers.delete(handle); });
        joins.forEach(function (j, ticket) { if (j.id === id) joins.delete(ticket); });
    }

    // ---- what the client calls ------------------------------------------------

    migrate();

    // Cross-origin downloads without CORS headers (resource packs, textures) are
    // retried over Wisp, if the page asks for it (26.x).
    if (options.fetchFallback) window.fetch = function (input, init) {
        return nativeFetch(input, init).catch(function (error) {
            var url = null;
            try {
                url = new URL(input instanceof Request ? input.url : String(input), location.href);
            } catch (e) {}
            if (!url || !/^https?:$/.test(url.protocol) || url.origin === location.origin
                    || (error && error.name === "AbortError")) {
                throw error;
            }
            return wispFetch(url.href, init);
        });
    };

    Object.defineProperty(globalThis, "__eaglerAccount", {
        value: Object.freeze({
            defaultWispURL: wispURL,
            wispURL: wispURL,
            setWispURL: setWispURL,
            joinWithHash: joinWithHash,
            state: function () {
                var store = readStore();
                return JSON.stringify({
                    phase: login.phase, code: login.code, url: login.url, error: login.error,
                    active: store.active !== null && find(store, store.active) ? store.active : null,
                    accounts: store.accounts.map(function (a) { return a.name; })
                });
            },
            // The active account's name and profile id, for the login packet.
            active: function () {
                var a = activeAccount();
                return a ? { name: a.name, id: a.id || null } : null;
            },
            startSignIn: startSignIn,
            cancelSignIn: cancelSignIn,
            // Called from a button press, inside the browser's user-activation window.
            openSignInPage: function () {
                if (!login.url) return false;
                var page = window.open(login.url, "_blank");
                if (!page) return false;
                page.opener = null;
                return true;
            },
            copyCode: function () {
                if (!login.code || !navigator.clipboard) return false;
                navigator.clipboard.writeText(login.code).catch(function () {});
                return true;
            },
            select: function (name) {
                var store = readStore();
                store.active = find(store, name) ? name : null;
                prepared = null;
                writeStore(store);
            },
            remove: function (name) {
                var store = readStore();
                var removed = find(store, name);
                if (removed && removed.id) forgetKeys(removed.id);
                store.accounts = store.accounts.filter(function (a) { return a.name !== name; });
                if (store.active === name) store.active = null;
                prepared = null;
                writeStore(store);
            },
            profile: profile,
            join: join,
            chatTicket: function () { return lastTicket; },
            chatKey: chatKey,
            sign: sign,
            servicesKeys: function () { return servicesKeys.list; },
            fetchJson: function (url) {
                return timeout(wispFetch(url, { headers: { "Accept": "application/dns-json" } })
                    .then(function (res) { return res.json(); }));
            }
        })
    });
})();
