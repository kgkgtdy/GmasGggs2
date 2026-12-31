/*
 * Joining Minecraft servers from the browser, shared by all versions of an origin.
 *
 * A stream is the TCP connection of one server: carried by the player's Wisp server for a plain
 * address, or by a WebSocket to TCP bridge for a ws:// or wss:// address. The game polls it by its
 * number; nothing here calls into the game. The key exchange of online-mode servers (1.3 to 1.20.4)
 * is done here as well, so that the game sees neither the secret nor the account's tokens, and the
 * session join is only ever made with a hash computed here for that very stream.
 *
 * Wisp: MercuryWorkshop/wisp-protocol, v1/protocol.md (ading2210, CC-BY-4.0).
 */
(function () {
    "use strict";
    if (globalThis.__eaglerJoin) return;

    var CLOSED = 0, CONNECTING = 1, CONNECTED = 2, FAILED = 3;
    var CONNECT_TIMEOUT_MS = 15000;
    var MAX_UNREAD = 32 * 1024 * 1024;
    var MAX_UNSENT = 4 * 1024 * 1024;
    var MAX_PAYLOAD = 65536;

    var script = document.currentScript;
    var baseURL = script && script.src ? script.src : location.href;
    ["eagler-account.js", "srv-resolver.js"].forEach(function (name) {
        var s = document.createElement("script");
        s.src = new URL(name + new URL(baseURL).search, baseURL).href;
        document.head.appendChild(s);
    });
    function account() { return globalThis.__eaglerAccount; }

    // ---- SHA-1, AES-128 in CFB8, RSA with PKCS #1 v1.5 padding ------------------
    // What the protocol prescribes. WebCrypto has neither CFB8 nor this RSA padding, and is
    // missing altogether on plain http.

    function sha1(bytes) {
        var length = bytes.length;
        var data = new Uint8Array(((length + 8 >> 6) + 1) * 64);
        data.set(bytes);
        data[length] = 0x80;
        var view = new DataView(data.buffer);
        view.setUint32(data.length - 8, Math.floor(length / 0x20000000));
        view.setUint32(data.length - 4, length << 3);
        var h = [0x67452301, 0xEFCDAB89 | 0, 0x98BADCFE | 0, 0x10325476, 0xC3D2E1F0 | 0];
        var w = new Int32Array(80);
        for (var p = 0; p < data.length; p += 64) {
            var i;
            for (i = 0; i < 16; ++i) w[i] = view.getInt32(p + i * 4);
            for (; i < 80; ++i) {
                var x = w[i - 3] ^ w[i - 8] ^ w[i - 14] ^ w[i - 16];
                w[i] = x << 1 | x >>> 31;
            }
            var a = h[0], b = h[1], c = h[2], d = h[3], e = h[4];
            for (i = 0; i < 80; ++i) {
                var f = i < 20 ? (b & c | ~b & d) + 0x5A827999 : i < 40 ? (b ^ c ^ d) + 0x6ED9EBA1
                    : i < 60 ? (b & c | b & d | c & d) + 0x8F1BBCDC : (b ^ c ^ d) + 0xCA62C1D6;
                var t = (a << 5 | a >>> 27) + f + e + w[i] | 0;
                e = d; d = c; c = b << 30 | b >>> 2; b = a; a = t;
            }
            h[0] = h[0] + a | 0; h[1] = h[1] + b | 0; h[2] = h[2] + c | 0;
            h[3] = h[3] + d | 0; h[4] = h[4] + e | 0;
        }
        var out = new Uint8Array(20);
        var o = new DataView(out.buffer);
        for (var k = 0; k < 5; ++k) o.setInt32(k * 4, h[k]);
        return out;
    }

    function hex(bytes) {
        var s = "";
        for (var i = 0; i < bytes.length; ++i) s += (bytes[i] < 16 ? "0" : "") + bytes[i].toString(16);
        return s;
    }

    // As Java's new BigInteger(digest).toString(16): signed, without leading zeros.
    function signedHex(digest) {
        var n = BigInt("0x" + hex(digest));
        if (digest[0] & 0x80) n -= 1n << BigInt(digest.length * 8);
        return n.toString(16);
    }

    var SBOX = new Uint8Array(256), T = new Int32Array(256);
    (function () {
        var p = 1, q = 1;
        do {
            p = (p ^ p << 1 ^ (p & 0x80 ? 0x11B : 0)) & 255;
            q ^= q << 1; q ^= q << 2; q ^= q << 4; q &= 255;
            if (q & 0x80) q ^= 9;
            SBOX[p] = (q ^ (q << 1 | q >> 7) ^ (q << 2 | q >> 6) ^ (q << 3 | q >> 5) ^ (q << 4 | q >> 4) ^ 0x63) & 255;
        } while (p !== 1);
        SBOX[0] = 0x63;
        for (var i = 0; i < 256; ++i) {
            var s = SBOX[i], s2 = (s << 1 ^ (s & 0x80 ? 0x11B : 0)) & 255;
            T[i] = s2 << 24 | s << 16 | s << 8 | s2 ^ s;
        }
    })();

    // One direction of AES/CFB8 with the key as the first register, as Minecraft uses it.
    function cfb8(key, decrypt) {
        var k = new Int32Array(44), i;
        for (i = 0; i < 4; ++i) k[i] = key[i * 4] << 24 | key[i * 4 + 1] << 16 | key[i * 4 + 2] << 8 | key[i * 4 + 3];
        for (var rcon = 1; i < 44; ++i) {
            var x = k[i - 1];
            if (i % 4 === 0) {
                x = (SBOX[x >>> 16 & 255] ^ rcon) << 24 | SBOX[x >>> 8 & 255] << 16 | SBOX[x & 255] << 8 | SBOX[x >>> 24];
                rcon = (rcon << 1 ^ (rcon & 0x80 ? 0x11B : 0)) & 255;
            }
            k[i] = k[i - 4] ^ x;
        }
        var r0 = k[0], r1 = k[1], r2 = k[2], r3 = k[3];
        return function (data) {
            for (var n = 0; n < data.length; ++n) {
                var a = r0 ^ k[0], b = r1 ^ k[1], c = r2 ^ k[2], d = r3 ^ k[3];
                for (var j = 4; j < 40; j += 4) {
                    var y, a2, b2, c2;
                    y = T[b >>> 16 & 255]; a2 = T[a >>> 24] ^ (y >>> 8 | y << 24);
                    y = T[c >>> 8 & 255]; a2 ^= y >>> 16 | y << 16;
                    y = T[d & 255]; a2 ^= (y >>> 24 | y << 8) ^ k[j];
                    y = T[c >>> 16 & 255]; b2 = T[b >>> 24] ^ (y >>> 8 | y << 24);
                    y = T[d >>> 8 & 255]; b2 ^= y >>> 16 | y << 16;
                    y = T[a & 255]; b2 ^= (y >>> 24 | y << 8) ^ k[j + 1];
                    y = T[d >>> 16 & 255]; c2 = T[c >>> 24] ^ (y >>> 8 | y << 24);
                    y = T[a >>> 8 & 255]; c2 ^= y >>> 16 | y << 16;
                    y = T[b & 255]; c2 ^= (y >>> 24 | y << 8) ^ k[j + 2];
                    y = T[a >>> 16 & 255]; d = T[d >>> 24] ^ (y >>> 8 | y << 24);
                    y = T[b >>> 8 & 255]; d ^= y >>> 16 | y << 16;
                    y = T[c & 255]; d ^= (y >>> 24 | y << 8) ^ k[j + 3];
                    a = a2; b = b2; c = c2;
                }
                // CFB8 only needs the first byte of the block
                var given = data[n], made = given ^ SBOX[a >>> 24] ^ k[40] >>> 24;
                data[n] = made;
                r0 = r0 << 8 | r1 >>> 24; r1 = r1 << 8 | r2 >>> 24; r2 = r2 << 8 | r3 >>> 24;
                r3 = r3 << 8 | (decrypt ? given : made) & 255;
            }
            return data;
        };
    }

    // {n, e, size} of an X.509 SubjectPublicKeyInfo with an RSA key; throws on anything else.
    function rsaKey(der) {
        var at = 0;
        function open(tag, end) {
            if (at + 2 > end || der[at++] !== tag) throw new Error("bad key");
            var length = der[at++];
            if (length & 0x80) {
                var count = length & 0x7F;
                if (count < 1 || count > 2 || at + count > end) throw new Error("bad key");
                for (length = 0; count > 0; --count) length = length << 8 | der[at++];
            }
            if (at + length > end) throw new Error("bad key");
            return at + length;
        }
        function integer(end) {
            var stop = open(2, end);
            if (stop === at || der[at] & 0x80) throw new Error("bad key");
            var n = BigInt("0x" + hex(der.subarray(at, stop)));
            at = stop;
            return n;
        }
        var end = open(0x30, der.length);
        var algorithm = open(0x30, end);
        if (hex(der.subarray(at, at + 11)) !== "06092a864886f70d010101") throw new Error("not RSA");
        at = algorithm;
        end = open(3, end);
        if (der[at++] !== 0) throw new Error("bad key");
        end = open(0x30, end);
        var n = integer(end), e = integer(end), bits = n.toString(2).length;
        if (bits < 512 || bits > 4096 || !(n & 1n) || e < 3n || e >> 32n || !(e & 1n)) throw new Error("bad key");
        return { n: n, e: e, size: bits + 7 >> 3 };
    }

    function rsaEncrypt(key, message) {
        if (message.length > key.size - 11) throw new Error("too long for the key");
        var block = new Uint8Array(key.size);
        crypto.getRandomValues(block);
        block[0] = 0;
        block[1] = 2;
        var border = key.size - message.length - 1;
        for (var i = 2; i < border; ++i) {
            while (block[i] === 0) block[i] = crypto.getRandomValues(new Uint8Array(1))[0];
        }
        block[border] = 0;
        block.set(message, border + 1);
        var base = BigInt("0x" + hex(block)), result = 1n;
        for (var e = key.e; e > 0n; e >>= 1n) {
            if (e & 1n) result = result * base % key.n;
            base = base * base % key.n;
        }
        var text = result.toString(16).padStart(key.size * 2, "0");
        for (var k = 0; k < key.size; ++k) block[k] = parseInt(text.substr(k * 2, 2), 16);
        return block;
    }

    // ---- streams ----------------------------------------------------------------

    var streams = new Map();
    var count = 0;

    function failed(s, reason) { end(s, FAILED, reason); }

    // What has arrived stays readable.
    function end(s, state, reason) {
        if (s.state === CLOSED || s.state === FAILED) return;
        s.state = state;
        s.error = reason || null;
        clearTimeout(s.timer);
        s.unsent = [];
        s.unsentBytes = 0;
        if (s.socket) {
            if (s.wisp && s.greeted && s.socket.readyState === WebSocket.OPEN) {
                try { s.socket.send(packet(4, new Uint8Array([2]))); } catch (e) {}
            }
            s.socket.onopen = s.socket.onmessage = s.socket.onclose = null;
            try { s.socket.close(); } catch (e) {}
        }
    }

    function received(s, bytes) {
        if (bytes.length === 0) return;
        s.unread.push(bytes);
        s.unreadBytes += bytes.length;
        if (s.unreadBytes > MAX_UNREAD) failed(s, "The server sends more than the game can take.");
    }

    // A Wisp packet of stream 1; every connection has a relay socket of its own.
    function packet(type, payload) {
        var p = new Uint8Array(5 + payload.length);
        p[0] = type;
        p[1] = 1;
        p.set(payload, 5);
        return p;
    }

    function flush(s) {
        while (s.credits > 0 && s.unsent.length && s.state === CONNECTED) {
            var data = s.unsent.shift();
            --s.credits;
            s.unsentBytes -= data.length;
            s.socket.send(packet(2, data));
        }
    }

    var WISP_REASONS = {
        0x41: "The Wisp server rejected this address.",
        0x42: "The server could not be reached. Check the address.",
        0x43: "The connection to the server timed out.",
        0x44: "The server refused the connection.",
        0x47: "The connection to the server timed out.",
        0x48: "The Wisp server does not allow this address.",
        0x49: "The Wisp server has too many connections."
    };
    var NOT_WISP = "This is not a Wisp server. Check the Wisp server address.";

    function wispPacket(s, data) {
        if (!(data instanceof ArrayBuffer) || data.byteLength < 5) return failed(s, NOT_WISP);
        var view = new DataView(data), type = view.getUint8(0), stream = view.getUint32(1, true);
        if (!s.greeted) {
            if (type !== 3 || stream !== 0 || data.byteLength !== 9) return failed(s, NOT_WISP);
            s.credits = view.getUint32(5, true);
            var host = new TextEncoder().encode(s.host), connect = new Uint8Array(3 + host.length);
            connect[0] = 1; // TCP
            connect[1] = s.port & 255;
            connect[2] = s.port >> 8;
            connect.set(host, 3);
            s.greeted = true;
            s.socket.send(packet(1, connect));
            clearTimeout(s.timer);
            s.state = CONNECTED;
        } else if (stream === 1 && type === 2) {
            received(s, new Uint8Array(data, 5));
        } else if (stream === 1 && type === 3 && data.byteLength === 9) {
            s.credits = view.getUint32(5, true);
            flush(s);
        } else if (stream <= 1 && type === 4 && data.byteLength === 6) {
            var reason = view.getUint8(5);
            if (reason === 2) end(s, CLOSED, null);
            else failed(s, WISP_REASONS[reason] || "The Wisp server ended the connection (reason " + reason + ").");
        } else {
            failed(s, "The Wisp server sent something unexpected.");
        }
    }

    function openSocket(s, url) {
        if (s.state !== CONNECTING) return;
        try {
            s.socket = new WebSocket(url);
        } catch (e) {
            return failed(s, location.protocol === "https:" && /^ws:/i.test(url)
                ? "This page is https, so the browser blocks ws:// addresses. Use a wss:// address."
                : "The browser does not accept this address.");
        }
        s.socket.binaryType = "arraybuffer";
        s.socket.onopen = function () {
            if (s.wisp) return; // connected after the greeting
            clearTimeout(s.timer);
            s.state = CONNECTED;
        };
        s.socket.onmessage = function (event) {
            if (s.wisp) wispPacket(s, event.data);
            else if (event.data instanceof ArrayBuffer) received(s, new Uint8Array(event.data));
            else failed(s, "This server does not speak the protocol of this version.");
        };
        s.socket.onclose = function () {
            if (s.state === CONNECTED && !s.wisp) return end(s, CLOSED, null);
            failed(s, !s.wisp ? "Could not connect to the server."
                : s.state === CONNECTED ? "The connection to the Wisp server was lost."
                : "Could not connect to the Wisp server. Check its address.");
        };
    }

    // {host, port, given} or null
    function parse(address, defaultPort) {
        var m = /^\[([0-9A-Fa-f:.]{2,45})\](?::(\d{1,5}))?$/.exec(address)
            || /^([^\s:\/?#@\[\]\\%]{1,253})(?::(\d{1,5}))?$/.exec(address);
        if (!m) return null;
        var host = m[1];
        if (host.indexOf(":") < 0) {
            // names with other letters become their punycode form
            try { host = new URL("http://" + host + "/").hostname; } catch (e) { return null; }
        }
        var port = m[2] ? Number(m[2]) : defaultPort;
        return host && port > 0 && port < 65536 ? { host: host, port: port, given: !!m[2] } : null;
    }

    function open(address, defaultPort, srv) {
        address = String(address).trim();
        var id = ++count;
        var s = { state: CONNECTING, error: null, needsWisp: false, wisp: false, host: "", port: 0,
            socket: null, timer: 0, greeted: false, credits: 0, unsent: [], unsentBytes: 0,
            unread: [], unreadBytes: 0, account: null, encryption: 0, key: null, answer: null,
            encrypt: null, decrypt: null };
        streams.set(id, s);
        s.timer = setTimeout(function () { failed(s, "The connection timed out."); }, CONNECT_TIMEOUT_MS);
        if (/^wss?:\/\//i.test(address)) {
            try {
                var url = new URL(address);
                s.host = url.hostname.replace(/^\[|\]$/g, "");
                s.port = Number(url.port) || (/^wss:/i.test(address) ? 443 : 80);
            } catch (e) {}
            openSocket(s, address);
            return id;
        }
        var target = parse(address, defaultPort);
        if (!target) {
            failed(s, "This is not a server address.");
            return id;
        }
        var wisp = account() ? account().wispURL() : null;
        if (!wisp) {
            s.needsWisp = true;
            failed(s, "Joining this server needs a Wisp server. Set one in the Wisp settings under Multiplayer.");
            return id;
        }
        s.wisp = true;
        s.host = target.host;
        s.port = target.port;
        s.account = account().active();
        if (srv && !target.given && globalThis.__eaglerResolveSrv) {
            globalThis.__eaglerResolveSrv(s.host, function (found) {
                var better = found ? parse(found, 0) : null;
                if (better) {
                    s.host = better.host;
                    s.port = better.port;
                }
                openSocket(s, wisp);
            });
        } else {
            openSocket(s, wisp);
        }
        return id;
    }

    function write(s, data) {
        if (s.state !== CONNECTED || data.length === 0) return;
        data = new Uint8Array(data); // a copy: the game may use its array again
        if (s.unsentBytes + s.socket.bufferedAmount + data.length > MAX_UNSENT) {
            return failed(s, "The connection is too slow: too much is waiting to be sent.");
        }
        if (s.encrypt) s.encrypt(data);
        if (!s.wisp) return s.socket.send(data);
        for (var at = 0; at < data.length; at += MAX_PAYLOAD) {
            var part = data.subarray(at, at + MAX_PAYLOAD), last = s.unsent[s.unsent.length - 1];
            // while there is no credit, small writes share a packet
            if (last && last.length + part.length <= MAX_PAYLOAD) {
                var joined = new Uint8Array(last.length + part.length);
                joined.set(last);
                joined.set(part, last.length);
                s.unsent[s.unsent.length - 1] = joined;
            } else {
                s.unsent.push(part);
            }
            s.unsentBytes += part.length;
        }
        flush(s);
    }

    function read(s, max) {
        var length = Math.min(max, s.unreadBytes), out = new Uint8Array(length), at = 0;
        while (at < length) {
            var first = s.unread[0], part = first.subarray(0, length - at);
            out.set(part, at);
            at += part.length;
            if (part.length === first.length) s.unread.shift();
            else s.unread[0] = first.subarray(part.length);
        }
        s.unreadBytes -= length;
        return s.decrypt ? s.decrypt(out) : out;
    }

    function beginEncryption(s, serverId, publicKey, verifyToken) {
        if (s.state !== CONNECTED || s.encryption !== 0) return;
        s.encryption = 1;
        function refuse(reason) {
            s.encryption = 3;
            failed(s, reason);
        }
        var secret = crypto.getRandomValues(new Uint8Array(16)), answer;
        publicKey = new Uint8Array(publicKey);
        try {
            if (!/^[ -~]{0,20}$/.test(serverId)) throw new Error("bad server id");
            var key = rsaKey(publicKey);
            answer = { secret: rsaEncrypt(key, secret), token: rsaEncrypt(key, new Uint8Array(verifyToken)) };
        } catch (e) {
            return refuse("The server sent an invalid encryption request.");
        }
        function ready() {
            if (s.state !== CONNECTED) return;
            s.key = secret;
            s.answer = answer;
            s.encryption = 2;
        }
        if (serverId === "-") return ready(); // offline mode in 1.3 to 1.6
        if (!s.wisp) {
            return refuse("This server checks Minecraft accounts. That works with its plain address through a Wisp server, not with a ws:// address.");
        }
        if (!s.account) {
            return refuse("This server checks Minecraft accounts. Sign in with your Microsoft account under Multiplayer, then join again.");
        }
        var id = new TextEncoder().encode(serverId), hashed = new Uint8Array(id.length + 16 + publicKey.length);
        hashed.set(id);
        hashed.set(secret, id.length);
        hashed.set(publicKey, id.length + 16);
        account().joinWithHash(s.account.name, signedHex(sha1(hashed))).then(ready, function (e) {
            refuse(e && e.code ? e.message : "The account check failed. Try again.");
        });
    }

    // ---- server icons ---------------------------------------------------------------
    // The "favicon" of a server's status answer: a 64x64 PNG as a data: address. Decoded here,
    // because the game would have to wait for it.

    var icons = new Map();

    function openIcon(favicon) {
        var m = /^data:image\/png;base64,([A-Za-z0-9+\/=\s]{32,131072})$/.exec(String(favicon));
        if (!m || typeof createImageBitmap !== "function") return 0;
        var id = ++count;
        icons.set(id, null);
        Promise.resolve().then(function () {
            var raw = atob(m[1].replace(/\s/g, "")), png = new Uint8Array(raw.length);
            for (var i = 0; i < raw.length; ++i) png[i] = raw.charCodeAt(i);
            // look at the size before anything is unpacked
            var view = new DataView(png.buffer);
            if (view.getUint32(0) !== 0x89504E47 || view.getUint32(16) !== 64 || view.getUint32(20) !== 64) throw new Error("not an icon");
            return createImageBitmap(new Blob([png], { type: "image/png" }));
        }).then(function (image) {
            var canvas = document.createElement("canvas");
            canvas.width = canvas.height = 64;
            var context = canvas.getContext("2d");
            context.drawImage(image, 0, 0);
            image.close();
            if (icons.has(id)) icons.set(id, new Uint8Array(context.getImageData(0, 0, 64, 64).data.buffer));
        }).catch(function () { icons.delete(id); });
        return id;
    }

    // ---- what the game calls ------------------------------------------------------

    var lastSeen = null, revision = 0;
    // f(stream, ...) for a stream number; null when there is no such stream
    function on(f) {
        return function (id, a, b, c) {
            var s = streams.get(id);
            return s ? f(s, a, b, c) : null;
        };
    }
    function info() { return JSON.parse(account().state()); }

    Object.defineProperty(globalThis, "__eaglerJoin", { value: Object.freeze({
        api: 1,
        available: function () { return !!account(); },
        open: open,
        state: function (id) { var s = streams.get(id); return s ? s.state : CLOSED; },
        error: on(function (s) { return s.error; }),
        needsWisp: function (id) { var s = streams.get(id); return !!s && s.needsWisp; },
        host: on(function (s) { return s.host; }),
        port: function (id) { var s = streams.get(id); return s ? s.port : 0; },
        loginName: on(function (s) { return s.account ? s.account.name : null; }),
        loginId: on(function (s) { return s.account ? s.account.id : null; }),
        unread: function (id) { var s = streams.get(id); return s ? s.unreadBytes : 0; },
        read: on(read),
        write: on(write),
        // Forgets the stream; the game keeps the texts it needs.
        close: function (id) {
            var s = streams.get(id);
            if (s) { end(s, CLOSED, null); streams.delete(id); }
        },
        beginEncryption: on(beginEncryption),
        encryptionState: function (id) { var s = streams.get(id); return s ? s.encryption : 0; },
        encryptedSecret: on(function (s) { return s.answer ? s.answer.secret : null; }),
        encryptedToken: on(function (s) { return s.answer ? s.answer.token : null; }),
        encryptOutput: on(function (s) { if (s.key && !s.encrypt) s.encrypt = cfb8(s.key, false); }),
        decryptInput: on(function (s, leftover) {
            if (s.key && !s.decrypt) s.decrypt = cfb8(s.key, true);
            leftover = new Uint8Array(leftover);
            return s.decrypt ? s.decrypt(leftover) : leftover;
        }),
        openIcon: openIcon,
        // 0 waiting, 1 there, 2 not usable
        iconState: function (id) { return !icons.has(id) ? 2 : icons.get(id) ? 1 : 0; },
        // 64 x 64 x RGBA, once
        takeIcon: function (id) { var p = icons.get(id) || null; icons.delete(id); return p; },
        revision: function () {
            var now = account() ? account().state() + account().wispURL() : "";
            if (now !== lastSeen) { lastSeen = now; ++revision; }
            return revision;
        },
        accounts: function () { return account() ? info().accounts.join("\n") : ""; },
        activeAccount: function () { return account() ? info().active : null; },
        select: function (name) { if (account()) account().select(name); },
        remove: function (name) { if (account()) account().remove(name); },
        signInPhase: function () {
            return account() ? ["idle", "starting", "code", "working"].indexOf(info().phase) : 0;
        },
        signInCode: function () { return account() ? info().code : ""; },
        signInError: function () { return account() ? info().error || null : null; },
        startSignIn: function () { if (account()) account().startSignIn(); },
        cancelSignIn: function () { if (account()) account().cancelSignIn(); },
        openSignInPage: function () { return !!account() && account().openSignInPage(); },
        copySignInCode: function () { return !!account() && account().copyCode(); },
        wispUrl: function () { return account() ? account().wispURL() : null; },
        setWispUrl: function (url) { return account() ? account().setWispURL(url) : "The join module is not loaded."; }
    }) });
})();
