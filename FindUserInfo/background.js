// background.js v6.0 - Bắt token từ /ajax/navigation/ request URL
// PHÁT HIỆN: Instagram gửi token trong request URL của /ajax/navigation/
// Tham số route_url=%2F%23access_token%3DEAAB... = /#access_token=EAABwz...

chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true }).catch(console.error);
chrome.action.onClicked.addListener((tab) => {
    chrome.sidePanel.open({ tabId: tab.id }).catch(console.error);
});

// ─── LOG ─────────────────────────────────────────────────────────────────────
function log(msg) {
    console.log(msg);
    chrome.runtime.sendMessage({ action: "DEBUG_LOG", message: msg }).catch(() => {});
}

// ─── SAVE TOKEN ───────────────────────────────────────────────────────────────
async function saveToken(token) {
    await chrome.storage.local.set({ ig_token: token, ig_token_ts: Date.now() });
    log("✅ TOKEN LƯU: " + token.substring(0, 30) + "...");
}

// ─── CHECK STATIC RESOURCES ──────────────────────────────────────────────────
function isStaticResource(urlStr) {
    if (!urlStr) return false;
    try {
        const u = new URL(urlStr);
        const hostname = u.hostname.toLowerCase();
        
        // Kiểm tra các subdomain static hoặc CDN của Facebook / Instagram
        if (
            hostname.includes("static.cdninstagram.com") ||
            hostname.includes("static.xx.fbcdn.net") ||
            hostname.includes("scontent.") ||
            hostname.includes("fbcdn.net") ||
            hostname.includes("cdninstagram.com")
        ) {
            if (hostname.startsWith("static.") || hostname.includes("scontent")) {
                return true;
            }
        }
        
        // Kiểm tra các đuôi file tĩnh thông dụng
        const pathname = u.pathname.toLowerCase();
        if (
            pathname.endsWith(".js") ||
            pathname.endsWith(".css") ||
            pathname.endsWith(".png") ||
            pathname.endsWith(".jpg") ||
            pathname.endsWith(".jpeg") ||
            pathname.endsWith(".gif") ||
            pathname.endsWith(".webp") ||
            pathname.endsWith(".svg") ||
            pathname.endsWith(".ico") ||
            pathname.endsWith(".woff") ||
            pathname.endsWith(".woff2") ||
            pathname.endsWith(".ttf") ||
            pathname.endsWith(".otf") ||
            pathname.endsWith(".mp4") ||
            pathname.endsWith(".mp3")
        ) {
            return true;
        }
    } catch (e) {}
    return false;
}

// ─── VALIDATE token có phải FB token thật không ──────────────────────────────
function isRealToken(token) {
    if (!token || token.length < 100) return false;              // Quá ngắn
    if (/([A-Z])\1{3,}/.test(token)) return false;             // 4+ ký tự hoa liên tiếp (AAAA) = EXIF fake
    if (!/^(EAA[A-Z]|IGQ|IGAAD)/.test(token)) return false;   // Phải bắt đầu đúng prefix
    return true;
}

// ─── GỬI EAA PAYLOAD VỀ PANEL ĐỂ HIỂN THỊ ───────────────────────────────────
function sendEAAScan(source, snippet) {
    chrome.runtime.sendMessage({
        action: "EAA_SCAN",
        source: source,
        snippet: snippet.substring(0, 500)
    }).catch(() => {});
}

// ─── EXTRACT TOKEN THEO CONTEXT (chỉ lấy từ access_token= param) ─────────────
function extractToken(raw, strict = false) {
    if (!raw || typeof raw !== "string") return null;

    let decoded = raw;
    // Decode URL nếu cần
    if (raw.includes("%")) {
        try { decoded = decodeURIComponent(raw); } catch(e) {}
        if (decoded.includes("%")) {
            try { decoded = decodeURIComponent(decoded); } catch(e) {}
        }
    }

    // Ưu tiên: tìm sau access_token= (context rõ ràng)
    const ctxMatch = decoded.match(/access_token=([A-Za-z0-9]{100,})/);
    if (ctxMatch && isRealToken(ctxMatch[1])) return ctxMatch[1];

    // Tìm trong route_url → decode → access_token=
    const routeMatch = decoded.match(/route_url=([^&\s]+)/);
    if (routeMatch) {
        try {
            let rd = decodeURIComponent(routeMatch[1]);
            if (rd.includes("%")) rd = decodeURIComponent(rd);
            const m = rd.match(/access_token=([A-Za-z0-9]{100,})/);
            if (m && isRealToken(m[1])) return m[1];
        } catch(e) {}
    }

    // Chỉ tìm thẳng nếu không strict
    if (!strict) {
        const direct = decoded.match(/(EAA[A-Za-z0-9]{150,}|IGQ[A-Za-z0-9]{100,})/);
        if (direct && isRealToken(direct[1])) return direct[1];
    }

    return null;
}

// ─── HÀM CHÍNH ───────────────────────────────────────────────────────────────
function getInstagramToken() {
    return new Promise((resolve, reject) => {
        let tabId = null;
        let resolved = false;

        function done(token, source) {
            if (resolved) return;
            resolved = true;
            clearTimeout(timeout);
            chrome.debugger.onEvent.removeListener(onEvent);
            if (tabId) {
                chrome.debugger.detach({ tabId }).catch(() => {});
                setTimeout(() => chrome.tabs.remove(tabId).catch(() => {}), 300);
            }
            log("🏆 TOKEN TỪ [" + source + "]: " + token.substring(0, 30) + "...");
            log("   Độ dài: " + token.length + " ký tự");
            saveToken(token);
            // Gửi token thẳng về panel để auto-fill input ngay lập tức
            chrome.runtime.sendMessage({ action: "TOKEN_FOUND", token }).catch(() => {});
            resolve(token);
        }

        function fail(msg) {
            if (resolved) return;
            resolved = true;
            clearTimeout(timeout);
            chrome.debugger.onEvent.removeListener(onEvent);
            if (tabId) {
                chrome.debugger.detach({ tabId }).catch(() => {});
                chrome.tabs.remove(tabId).catch(() => {});
            }
            log("❌ THẤT BẠI: " + msg);
            reject(msg);
        }

        const timeout = setTimeout(() => fail("Timeout 90s"), 90000);

        const onEvent = (source, method, params) => {
            if (source.tabId !== tabId || resolved) return;

            // ── BẮT TOKEN TỪ NETWORK REQUESTS ───────────────────────────────
            if (method === "Network.requestWillBeSent") {
                const reqUrl = params.request?.url || "";
                const requestId = params.requestId;
                const method_ = params.request?.method || "";

                // Loại bỏ các request tĩnh
                if (isStaticResource(reqUrl)) return;

                // Priority 1: /ajax/navigation/ — token trong POST BODY (route_url param)
                // POST body: route_url=%2F%23access_token%3DEAABwz...
                if (reqUrl.includes("/ajax/navigation/")) {
                    log("📡 /ajax/navigation/ POST bắt được → đọc full body...");

                    function parseNavigationBody(body) {
                        log("   body preview: " + body.substring(0, 120));
                        // Tìm route_url=... trong body
                        const routeMatch = body.match(/route_url=([^&\s]+)/);
                        if (routeMatch) {
                            try {
                                // Decode 1-2 lần vì có thể double-encoded
                                let decoded = decodeURIComponent(routeMatch[1]);
                                if (decoded.includes("%")) decoded = decodeURIComponent(decoded);
                                log("   route_url decoded: " + decoded);
                                // Tìm access_token=EAABwz...
                                const tokenMatch = decoded.match(/access_token=([A-Za-z0-9]{30,})/);
                                if (tokenMatch) return tokenMatch[1];
                            } catch(e) { log("   decode error: " + e.message); }
                        }
                        // Fallback: tìm thẳng EAA... trong body
                        return extractToken(body);
                    }

                    // Thử quick từ postData rút gọn
                    const quick = params.request?.postData || "";
                    if (quick.includes("route_url") || quick.includes("access_token")) {
                        const t = parseNavigationBody(quick);
                        if (t) return done(t, "/ajax/navigation/ (quick)");
                    }

                    // Lấy FULL body không truncate
                    chrome.debugger.sendCommand({ tabId }, "Network.getRequestPostData",
                        { requestId },
                        (result) => {
                            if (resolved || chrome.runtime.lastError) return;
                            const body = result?.postData || "";
                            if (!body) return;
                            const t = parseNavigationBody(body);
                            if (t) return done(t, "/ajax/navigation/ POST body");
                        }
                    );
                }

                // Priority 2: graph.instagram.com/logging_client_events
                // POST body: access_token=EAA...&data=[...]
                else if (reqUrl.includes("logging_client_events")) {
                    log("📡 logging_client_events bắt được → đọc full body...");
                    chrome.debugger.sendCommand({ tabId }, "Network.getRequestPostData",
                        { requestId },
                        (result) => {
                            if (resolved || chrome.runtime.lastError) return;
                            const body = result?.postData || "";
                            if (!body) return;
                            log("   body preview: " + body.substring(0, 100));
                            const t = extractToken(body);
                            if (t) return done(t, "logging_client_events");
                        }
                    );
                }

                // Priority 3: Authorization Bearer header
                const auth = params.request?.headers?.["Authorization"] || "";
                if (auth.startsWith("Bearer ") && auth.length > 50) {
                    const candidate = auth.replace("Bearer ", "").trim();
                    if (/^(EAA|IGQ|IGAAD)/.test(candidate)) {
                        return done(candidate, "Authorization header");
                    }
                }
            }


            // ── QUÉT TOÀN BỘ RESPONSE — gửi EAA_SCAN về panel ────────────────
            if (method === "Network.responseReceived") {
                const resUrl = params.response?.url || "";
                if (isStaticResource(resUrl)) return; // Không quét các file tĩnh!
                const status  = params.response?.status;
                const contentType = params.response?.headers?.["content-type"] ||
                                    params.response?.headers?.["Content-Type"] || "";
                const isReadable = contentType.includes("json") ||
                                   contentType.includes("text") ||
                                   contentType.includes("javascript");
                if (!isReadable) return;

                chrome.debugger.sendCommand(
                    { tabId }, "Network.getResponseBody",
                    { requestId: params.requestId },
                    (result) => {
                        if (chrome.runtime.lastError || !result?.body) return;
                        const body = result.body;

                        // Gửi về panel để hiện ở EAA Scanner nếu có EAA
                        if (body.includes("EAA") || body.includes("IGQ") || body.includes("access_token")) {
                            sendEAAScan(resUrl, body);
                        }

                        // Thử lấy token (validate nghiêm ngặt)
                        if (!resolved) {
                            const token = extractToken(body);
                            if (token) return done(token, "response: " + resUrl.substring(0, 50));
                        }
                    }
                );
            }
        };

        // ── Khởi tạo + mở tab ─────────────────────────────────────────────────
        log("🚀 Bắt đầu... Mở tab trắng để attach debugger");
        chrome.tabs.create({ url: "about:blank", active: true }, async (tab) => {
            tabId = tab.id;

            try {
                await chrome.debugger.attach({ tabId }, "1.3");
                await chrome.debugger.sendCommand({ tabId }, "Network.enable", {
                    maxPostDataSize: 65536
                });
                log("✅ Debugger attached + Network.enable OK");
            } catch (err) {
                return fail("Không thể attach debugger: " + err.message);
            }

            chrome.debugger.onEvent.addListener(onEvent);

            // Điều hướng đến #get_access_token → Instagram sẽ gọi /ajax/navigation/
            // với route_url chứa access_token nếu user đã đăng nhập
            log("🌍 Navigate đến instagram.com/#get_access_token ...");
            await chrome.tabs.update(tabId, {
                url: "https://www.instagram.com/#get_access_token",
                active: true
            }).catch(e => log("⚠️ Update URL error: " + e));

            log("⏳ Đang chờ Instagram gọi /ajax/navigation/ ...");
            log("   (Nếu chưa đăng nhập → hãy đăng nhập trong tab)");

            // Sau 5s nếu chưa có token, thử reload với URL khác
            setTimeout(() => {
                if (!resolved) {
                    log("🔄 Thử navigate lại với /accounts/login/ để kích hoạt token flow...");
                    chrome.tabs.update(tabId, {
                        url: "https://www.instagram.com/accounts/login/?next=%2F%23get_access_token",
                        active: true
                    }).catch(() => {});
                }
            }, 8000);
        });
    });
}

// ─── FETCH FB USER PROFILE (Graph API) ──────────────────────────────────────
async function fetchFBUserProfile(userId, token) {
    const fields = 'id,name,picture.width(2048).height(2048),gender,birthday,hometown,location,email,link';
    const url = `https://graph.facebook.com/v20.0/${userId}?fields=${encodeURIComponent(fields)}&access_token=${encodeURIComponent(token)}`;
    try {
        const resp = await fetch(url);
        const data = await resp.json();
        if (data.error) {
            return { id: userId, error: `${data.error.code}: ${data.error.message}` };
        }
        return {
            id: data.id || userId,
            name: data.name || 'N/A',
            avatar: data.picture?.data?.url || `https://graph.facebook.com/v20.0/${userId}/picture?width=2048&height=2048&access_token=${encodeURIComponent(token)}`,
            gender: data.gender || 'N/A',
            birthday: data.birthday || 'N/A',
            hometown: data.hometown?.name || 'N/A',
            location: data.location?.name || 'N/A',
            email: data.email || 'N/A',
            link: data.link || `https://www.facebook.com/${data.id || userId}`,
            fetched_at: new Date().toISOString()
        };
    } catch (err) {
        return { id: userId, error: err.message };
    }
}

// ─── CHECK BATCH FB IDs ───────────────────────────────────────────────────────
async function checkFBIds(ids, token) {
    if (!token) {
        // Thử lấy từ storage
        const res = await new Promise(resolve => chrome.storage.local.get(['ig_token', 'fb_token'], resolve));
        token = res.ig_token || res.fb_token || null;
    }
    if (!token) {
        return { ok: false, error: 'Chưa có token. Hãy lấy token trước.' };
    }
    const results = [];
    for (const id of ids) {
        const profile = await fetchFBUserProfile(id, token);
        results.push(profile);
        log(`🔍 CheckFBId [${id}]: ${profile.name || profile.error || 'unknown'}`);
    }
    return { ok: true, results };
}

// ─── SCRAPE GROUP INFO FROM HTML ──────────────────────────────────────────────
async function scrapeGroupInfoFromHTML(groupId) {
    const url = `https://www.facebook.com/groups/${groupId}/`;
    try {
        const resp = await fetch(url, {
            headers: {
                "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36"
            }
        });
        const html = await resp.text();
        
        let name = "";
        const titleMatch = html.match(/<meta\s+property="og:title"\s+content="([^"]+)"/i) || 
                           html.match(/<meta\s+name="twitter:title"\s+content="([^"]+)"/i);
        if (titleMatch) {
            name = titleMatch[1];
        } else {
            const docTitleMatch = html.match(/<title>([^<]+)<\/title>/i);
            if (docTitleMatch) {
                name = docTitleMatch[1];
            }
        }
        
        if (name) {
            name = name.replace(/\s*\|\s*Facebook\s*/gi, "").replace(/Group\s*\|\s*/gi, "").trim();
            // Decode HTML entities
            name = name.replace(/&#(\d+);/g, (match, dec) => String.fromCharCode(dec))
                       .replace(/&amp;/g, "&")
                       .replace(/&lt;/g, "<")
                       .replace(/&gt;/g, ">")
                       .replace(/&quot;/g, '"')
                       .replace(/&#039;/g, "'");
        }
        
        let avatar = "";
        const imgMatch = html.match(/<meta\s+property="og:image"\s+content="([^"]+)"/i) ||
                         html.match(/<meta\s+name="twitter:image"\s+content="([^"]+)"/i);
        if (imgMatch) {
            avatar = imgMatch[1];
            avatar = avatar.replace(/&amp;/g, "&");
        }
        
        return {
            id: groupId,
            name: name || "N/A",
            avatar: avatar || "https://www.facebook.com/images/groups/groups-default-cover-photo-2x.png",
            privacy: html.includes('"privacy":"SECRET"') ? "SECRET" : (html.includes('"privacy":"CLOSED"') ? "CLOSED" : "N/A"),
            type: "group",
            scraped: true,
            fetched_at: new Date().toISOString()
        };
    } catch (err) {
        return { id: groupId, error: err.message, scraped: true, type: "group", fetched_at: new Date().toISOString() };
    }
}

// ─── FETCH FB GROUP INFO ──────────────────────────────────────────────────────
async function fetchFBGroupInfo(groupId, token) {
    if (!token) {
        return await scrapeGroupInfoFromHTML(groupId);
    }
    const fields = 'id,name,picture.width(2048).height(2048),privacy,description';
    const url = `https://graph.facebook.com/v20.0/${groupId}?fields=${encodeURIComponent(fields)}&access_token=${encodeURIComponent(token)}`;
    try {
        const resp = await fetch(url);
        const data = await resp.json();
        if (data.error) {
            log(`⚠️ Graph API không lấy được group ${groupId}: ${data.error.message}. Fallback sang scrape HTML...`);
            return await scrapeGroupInfoFromHTML(groupId);
        }
        return {
            id: data.id || groupId,
            name: data.name || 'N/A',
            avatar: data.picture?.data?.url || `https://graph.facebook.com/v20.0/${groupId}/picture?width=2048&height=2048&access_token=${encodeURIComponent(token)}`,
            privacy: data.privacy || 'N/A',
            description: data.description || 'N/A',
            type: 'group',
            fetched_at: new Date().toISOString()
        };
    } catch (err) {
        log(`⚠️ Graph API group fetch error: ${err.message}. Fallback sang scrape HTML...`);
        return await scrapeGroupInfoFromHTML(groupId);
    }
}

// ─── CHECK BATCH FB GROUP IDs ─────────────────────────────────────────────────
async function checkFBGroupIds(ids, token) {
    if (!token) {
        const res = await new Promise(resolve => chrome.storage.local.get(['ig_token', 'fb_token'], resolve));
        token = res.ig_token || res.fb_token || null;
    }
    const results = [];
    for (const id of ids) {
        const groupInfo = await fetchFBGroupInfo(id, token);
        results.push(groupInfo);
        log(`🔍 CheckGroupFBId [${id}]: ${groupInfo.name || groupInfo.error || 'unknown'}`);
    }
    return { ok: true, results };
}

// ─── WEBSOCKET CLIENT ────────────────────────────────────────────────────────
let ws = null;
let wsStatus = "DISCONNECTED";
let wsStatusText = "🔴 Chưa kết nối";
let wsIp = "127.0.0.1";
let pingInterval = null;
let reconnectTimeout = null;

function sendWSStatus(status, text) {
    wsStatus = status;
    wsStatusText = text;
    chrome.runtime.sendMessage({
        action: "WS_STATUS",
        status: wsStatus,
        statusText: wsStatusText
    }).catch(() => {});
}

function connectWS(ip) {
    if (ws) {
        try { ws.close(); } catch(e) {}
        ws = null;
    }
    clearTimeout(reconnectTimeout);
    clearInterval(pingInterval);

    wsIp = ip || "127.0.0.1";
    let wsUrl = wsIp.trim();
    if (!wsUrl.startsWith("ws://") && !wsUrl.startsWith("wss://")) {
        wsUrl = "ws://" + wsUrl;
    }
    
    // Đảm bảo luôn sử dụng port 8002 nếu không có port chỉ định
    try {
        const u = new URL(wsUrl);
        if (!u.port) {
            wsUrl = `${u.protocol}//${u.hostname}:8002${u.pathname}`;
        }
    } catch(e) {
        if (!wsUrl.includes(":") || wsUrl.split(":").length < 3) {
            wsUrl = wsUrl + ":8002";
        }
    }

    log(`🔌 Bắt đầu kết nối WebSocket tới: ${wsUrl}...`);
    sendWSStatus("CONNECTING", `🟡 Đang kết nối tới ${wsUrl}...`);

    try {
        ws = new WebSocket(wsUrl);

        ws.onopen = () => {
            log(`🟢 WebSocket đã kết nối thành công tới ${wsUrl}`);
            sendWSStatus("CONNECTED", `🟢 Đang kết nối tới ${wsUrl}`);

            // 1. Gửi ngay lập tức 1 nhịp để Server nhận diện nó là Token Worker
            ws.send(JSON.stringify({ 
                type: "ping",
                name: "token",
                Area: "token"
            }));

            // 2. Thiết lập gửi duy trì mỗi 10 giây
            pingInterval = setInterval(() => {
                if (ws && ws.readyState === WebSocket.OPEN) {
                    ws.send(JSON.stringify({ 
                        type: "ping",
                        name: "token",
                        Area: "token"
                    }));
                }
            }, 10000);
        };

        ws.onmessage = (event) => {
            log(`📨 WebSocket nhận được tin nhắn: ${event.data}`);
            try {
                let parsed = {};
                try {
                    parsed = JSON.parse(event.data);
                } catch(e) {
                    parsed = { command: event.data }; // Fallback nếu là text thuần
                }

                const cmd = (parsed.command || parsed.action || event.data || "").toLowerCase();
                if (cmd === "get_token" || cmd === "get_instagram_token" || cmd === "request_token" || cmd.includes("gettoken")) {
                    log("🚀 Nhận lệnh GET_TOKEN từ WebSocket! Đang tiến hành lấy token...");
                    getInstagramToken()
                        .then(token => {
                            log("✅ Lấy token thành công qua lệnh WS! Gửi trả về server...");
                            ws.send(JSON.stringify({
                                action: "token_response",
                                name: "token",
                                Area: "token",
                                ok: true,
                                token: token
                            }));
                        })
                        .catch(err => {
                            log(`❌ Lấy token thất bại qua lệnh WS: ${err}`);
                            ws.send(JSON.stringify({
                                action: "token_response",
                                name: "token",
                                Area: "token",
                                ok: false,
                                error: String(err)
                            }));
                        });
                } else if (cmd === "check_fb_ids" || parsed.command === "check_fb_ids" || parsed.action === "check_fb_ids") {
                    // Server gửi mảng ID cần kiểm tra
                    const ids = parsed.ids || parsed.data || [];
                    const token = parsed.token || null;
                    if (!Array.isArray(ids) || ids.length === 0) {
                        log("⚠️ check_fb_ids: Không có ID nào được gửi");
                        if (ws && ws.readyState === WebSocket.OPEN) {
                            ws.send(JSON.stringify({
                                action: "fb_ids_result",
                                ok: false,
                                error: "ids array is empty",
                                request_id: parsed.request_id || null
                            }));
                        }
                    } else {
                        log(`🔍 Nhận lệnh check_fb_ids: ${ids.length} ID → [${ids.slice(0,5).join(', ')}${ids.length > 5 ? '...' : ''}]`);
                        checkFBIds(ids, token)
                            .then(result => {
                                log(`✅ check_fb_ids xong: ${result.results?.length || 0} kết quả`);
                                if (ws && ws.readyState === WebSocket.OPEN) {
                                    ws.send(JSON.stringify({
                                        action: "fb_ids_result",
                                        ok: result.ok,
                                        results: result.results || [],
                                        error: result.error || null,
                                        request_id: parsed.request_id || null,
                                        total: result.results?.length || 0
                                    }));
                                }
                            })
                            .catch(err => {
                                log(`❌ check_fb_ids lỗi: ${err.message}`);
                                if (ws && ws.readyState === WebSocket.OPEN) {
                                    ws.send(JSON.stringify({
                                        action: "fb_ids_result",
                                        ok: false,
                                        error: String(err),
                                        request_id: parsed.request_id || null
                                    }));
                                }
                            });
                    }
                } else if (cmd === "check_group_fb_ids" || parsed.command === "check_group_fb_ids" || parsed.action === "check_group_fb_ids") {
                    // Server gửi ID hoặc mảng ID group cần kiểm tra
                    let ids = parsed.ids || parsed.data || [];
                    if (!Array.isArray(ids)) {
                        if (typeof ids === 'string' || typeof ids === 'number') {
                            ids = [String(ids)];
                        } else {
                            ids = [];
                        }
                    }
                    if (parsed.id) {
                        ids.push(String(parsed.id));
                    }
                    // Loại bỏ phần trùng lặp
                    ids = [...new Set(ids)];
                    
                    const token = parsed.token || null;
                    if (ids.length === 0) {
                        log("⚠️ check_group_fb_ids: Không có ID nào được gửi");
                        if (ws && ws.readyState === WebSocket.OPEN) {
                            ws.send(JSON.stringify({
                                action: "group_fb_ids_result",
                                ok: false,
                                error: "group ids array is empty",
                                request_id: parsed.request_id || null
                            }));
                        }
                    } else {
                        log(`🔍 Nhận lệnh check_group_fb_ids: ${ids.length} ID → [${ids.slice(0,5).join(', ')}${ids.length > 5 ? '...' : ''}]`);
                        checkFBGroupIds(ids, token)
                            .then(result => {
                                log(`✅ check_group_fb_ids xong: ${result.results?.length || 0} kết quả`);
                                if (ws && ws.readyState === WebSocket.OPEN) {
                                    ws.send(JSON.stringify({
                                        action: "group_fb_ids_result",
                                        ok: result.ok,
                                        results: result.results || [],
                                        error: result.error || null,
                                        request_id: parsed.request_id || null,
                                        total: result.results?.length || 0
                                    }));
                                }
                            })
                            .catch(err => {
                                log(`❌ check_group_fb_ids lỗi: ${err.message}`);
                                if (ws && ws.readyState === WebSocket.OPEN) {
                                    ws.send(JSON.stringify({
                                        action: "group_fb_ids_result",
                                        ok: false,
                                        error: String(err),
                                        request_id: parsed.request_id || null
                                    }));
                                }
                            });
                    }
                } else if (parsed.type === "pong" || event.data === "pong") {
                    // Nhận phản hồi pong từ server
                }
            } catch(err) {
                log(`⚠️ Lỗi xử lý tin nhắn WebSocket: ${err.message}`);
            }
        };

        ws.onerror = (err) => {
            log(`❌ WebSocket lỗi kết nối.`);
        };

        ws.onclose = () => {
            log("🔴 WebSocket đã đóng kết nối.");
            sendWSStatus("DISCONNECTED", `🔴 Mất kết nối tới ${wsUrl}. Đang kết nối lại...`);
            
            // Tự động kết nối lại sau 3 giây
            reconnectTimeout = setTimeout(() => {
                connectWS(wsIp);
            }, 3000);
        };

    } catch (e) {
        log(`❌ Không thể khởi tạo WebSocket: ${e.message}`);
        sendWSStatus("DISCONNECTED", `🔴 Lỗi: ${e.message}`);
        reconnectTimeout = setTimeout(() => {
            connectWS(wsIp);
        }, 5000);
    }
}

// Khởi chạy WebSocket khi Service Worker khởi động
chrome.storage.local.get(["ws_ip"], (res) => {
    const ip = res.ws_ip || "127.0.0.1";
    connectWS(ip);
});

// ─── MESSAGE HANDLER ──────────────────────────────────────────────────────────
chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
    if (msg.action === "GET_INSTAGRAM_TOKEN") {
        log("📨 Nhận lệnh GET_INSTAGRAM_TOKEN từ panel");
        getInstagramToken()
            .then(token => sendResponse({ ok: true, token }))
            .catch(err => sendResponse({ ok: false, error: String(err) }));
        return true;
    }

    if (msg.action === "CHECK_TOKEN") {
        chrome.storage.local.get(["ig_token", "ig_token_ts"], (res) => {
            const expired = !res.ig_token_ts || (Date.now() - res.ig_token_ts) > 55 * 24 * 60 * 60 * 1000;
            sendResponse({ token: res.ig_token || null, expired });
        });
        return true;
    }

    if (msg.action === "GET_WS_STATUS") {
        sendResponse({ status: wsStatus, statusText: wsStatusText });
        return true;
    }

    if (msg.action === "RECONNECT_WS") {
        log(`📨 Nhận yêu cầu kết nối lại WebSocket tới: ${msg.ip}`);
        connectWS(msg.ip);
        sendResponse({ ok: true });
        return true;
    }

    if (msg.action === "FETCH_GROUP_INFO") {
        fetchFBGroupInfo(msg.groupId, msg.token)
            .then(data => sendResponse({ ok: true, data }))
            .catch(err => sendResponse({ ok: false, error: String(err) }));
        return true;
    }

    if (msg.action === "FETCH_USER_PROFILE") {
        fetchFBUserProfile(msg.userId, msg.token)
            .then(data => sendResponse({ ok: true, data }))
            .catch(err => sendResponse({ ok: false, error: String(err) }));
        return true;
    }

    return false;
});

// ─── TRAFFIC LOG (gọn, chỉ domain + path) ────────────────────────────────────
chrome.webRequest.onBeforeRequest.addListener(
    (details) => {
        if (isStaticResource(details.url)) return; // Không log link tĩnh!
        try {
            const u = new URL(details.url);
            log(`[Traffic] ${details.method} ${u.hostname}${u.pathname.substring(0, 60)}`);
        } catch {
            log(`[Traffic] ${details.url.substring(0, 80)}`);
        }
    },
    { urls: ["<all_urls>"] }
);

log("🟢 Background v6.0 — Bắt token từ /ajax/navigation/ route_url param");