// panel.js - giao diện quét Facebook Graph API

let scannedData = [];

// Helper log (hiển thị trong console của side panel)
function logDebug(msg) { 
    console.log("[DEBUG]", msg); 
    const logBox = document.getElementById('debug-log');
    if (logBox) {
        const now = new Date();
        const timeStr = `${now.getHours().toString().padStart(2, '0')}:${now.getMinutes().toString().padStart(2, '0')}:${now.getSeconds().toString().padStart(2, '0')}.${now.getMilliseconds().toString().padStart(3, '0')}`;
        
        const logEntry = document.createElement('div');
        logEntry.className = 'log-entry';
        logEntry.textContent = `[${timeStr}] ${msg}`;
        logEntry.style.padding = "2px 0";
        logEntry.style.borderBottom = "1px solid #111";
        logEntry.style.wordBreak = "break-all";

        // Tự động ẩn nếu không khớp từ khoá lọc hiện tại
        const filterInput = document.getElementById('log-filter');
        if (filterInput && filterInput.value) {
            const query = filterInput.value.toLowerCase();
            if (!logEntry.textContent.toLowerCase().includes(query)) {
                logEntry.style.display = "none";
            }
        }

        logBox.appendChild(logEntry);

        // Giới hạn số dòng log (VD: 1500 dòng) để tránh lag do lượng traffic quá lớn
        if (logBox.children.length > 1500) {
            logBox.removeChild(logBox.firstChild);
        }

        logBox.scrollTop = logBox.scrollHeight;
    }
}

// Hàm hiển thị traffic chi tiết (collapsible)
function logTraffic(traffic) {
    console.log("[TRAFFIC]", traffic);
    const logBox = document.getElementById('debug-log');
    if (logBox) {
        const now = new Date();
        const timeStr = `${now.getHours().toString().padStart(2, '0')}:${now.getMinutes().toString().padStart(2, '0')}:${now.getSeconds().toString().padStart(2, '0')}.${now.getMilliseconds().toString().padStart(3, '0')}`;

        const container = document.createElement('div');
        container.className = 'log-entry traffic-entry collapsed';
        
        // Header
        const header = document.createElement('div');
        header.className = 'traffic-header';

        const leftSpan = document.createElement('span');
        
        // Rút gọn URL hiển thị
        let displayUrl = traffic.url;
        try {
            const urlObj = new URL(traffic.url);
            displayUrl = urlObj.hostname + (urlObj.pathname.length > 30 ? urlObj.pathname.substring(0, 30) + '...' : urlObj.pathname);
        } catch (e) {}

        leftSpan.innerHTML = `[${timeStr}] 🌐 <span style="color: #38bdf8; font-weight: bold;">[${traffic.source || 'Traffic'}]</span> <strong style="color: #f43f5e;">${traffic.method}</strong> ${displayUrl}`;

        const rightSpan = document.createElement('span');
        const status = traffic.status || 'PENDING';
        rightSpan.textContent = status;
        if (typeof status === 'number' && status >= 200 && status < 300) {
            rightSpan.style.color = '#00ffaa';
        } else if (status === 200 || status === '200' || status === 'OK' || status === 'Success') {
            rightSpan.style.color = '#00ffaa';
        } else {
            rightSpan.style.color = '#ff4444';
        }

        header.appendChild(leftSpan);
        header.appendChild(rightSpan);
        container.appendChild(header);

        // Details
        const details = document.createElement('div');
        details.className = 'traffic-details';
        details.style.display = 'none';

        // URL block
        const urlBlock = document.createElement('div');
        urlBlock.className = 'traffic-url-block';
        urlBlock.innerHTML = `<strong>URL:</strong> ${traffic.url}`;
        details.appendChild(urlBlock);

        // Request Headers
        if (traffic.requestHeaders && Object.keys(traffic.requestHeaders).length > 0) {
            const label = document.createElement('strong');
            label.textContent = 'Request Headers';
            details.appendChild(label);

            const pre = document.createElement('pre');
            pre.style.color = '#88c8ff';
            pre.textContent = typeof traffic.requestHeaders === 'string' ? traffic.requestHeaders : JSON.stringify(traffic.requestHeaders, null, 2);
            details.appendChild(pre);
        }

        // Request Payload
        const labelPayload = document.createElement('strong');
        labelPayload.textContent = 'Request Payload / Params';
        details.appendChild(labelPayload);

        const prePayload = document.createElement('pre');
        prePayload.style.color = '#f472b6';
        let payloadText = "None";
        if (traffic.payload) {
            payloadText = typeof traffic.payload === 'string' ? traffic.payload : JSON.stringify(traffic.payload, null, 2);
        } else {
            // Trích xuất query params nếu có
            try {
                const urlObj = new URL(traffic.url);
                const qParams = {};
                for (const [k, v] of urlObj.searchParams.entries()) {
                    qParams[k] = v;
                }
                if (Object.keys(qParams).length > 0) {
                    payloadText = JSON.stringify(qParams, null, 2);
                }
            } catch (e) {}
        }
        prePayload.textContent = payloadText;
        details.appendChild(prePayload);

        // Response Headers
        if (traffic.responseHeaders && Object.keys(traffic.responseHeaders).length > 0) {
            const label = document.createElement('strong');
            label.textContent = 'Response Headers';
            details.appendChild(label);

            const pre = document.createElement('pre');
            pre.style.color = '#88c8ff';
            pre.textContent = typeof traffic.responseHeaders === 'string' ? traffic.responseHeaders : JSON.stringify(traffic.responseHeaders, null, 2);
            details.appendChild(pre);
        }

        // Response Body
        const labelResp = document.createElement('strong');
        labelResp.textContent = 'Response Body';
        details.appendChild(labelResp);

        const preResp = document.createElement('pre');
        preResp.style.color = '#34d399';
        let respText = traffic.responseBody || "[Empty or unavailable]";
        try {
            const parsed = JSON.parse(respText);
            respText = JSON.stringify(parsed, null, 2);
        } catch (e) {}
        preResp.textContent = respText;
        details.appendChild(preResp);

        container.appendChild(details);

        // Toggle click
        header.addEventListener('click', () => {
            const isCollapsed = container.classList.contains('collapsed');
            if (isCollapsed) {
                container.classList.remove('collapsed');
                details.style.display = 'block';
            } else {
                container.classList.add('collapsed');
                details.style.display = 'none';
            }
        });

        // Áp dụng bộ lọc ngay lập tức nếu đang có từ khoá tìm kiếm
        const filterInput = document.getElementById('log-filter');
        if (filterInput && filterInput.value) {
            const query = filterInput.value.toLowerCase();
            if (!container.textContent.toLowerCase().includes(query)) {
                container.style.display = "none";
            }
        }

        logBox.appendChild(container);

        // Giới hạn số lượng logs tránh làm lag giao diện
        if (logBox.children.length > 1500) {
            logBox.removeChild(logBox.firstChild);
        }

        logBox.scrollTop = logBox.scrollHeight;
    }
}

// Lắng nghe log và traffic từ background.js
chrome.runtime.onMessage.addListener((msg) => {
    if (msg.action === "DEBUG_LOG") {
        logDebug(msg.message);
    }
    if (msg.action === "TOKEN_FOUND" && msg.token) {
        logDebug("🎉 Auto-fill token vào ô nhập!");
        const tokenInput = document.getElementById('token-input');
        const tokenStatus = document.getElementById('token-status');
        if (tokenInput) {
            tokenInput.value = msg.token;
            chrome.storage.local.set({ fb_token: msg.token });
        }
        if (tokenStatus) {
            tokenStatus.textContent = "✅ Token lấy thành công và đã lưu!";
            tokenStatus.className = "ok";
        }
        const autoBtn = document.getElementById('auto-token-btn');
        if (autoBtn) { autoBtn.disabled = false; autoBtn.textContent = "🔑 TỰ LẤY"; }
    }
    if (msg.action === "TRAFFIC_LOG") {
        logTraffic(msg.traffic);
    }
    // EAA Scanner: hiển thị FULL payload có EAA/IGQ/access_token
    if (msg.action === "EAA_SCAN" && msg.source) {
        const eaaLog = document.getElementById('eaa-log');
        const filterInput = document.getElementById('eaa-filter');
        if (!eaaLog) return;

        // Lọc theo URL nếu có filter
        const filterVal = filterInput?.value?.toLowerCase() || "";
        if (filterVal && !msg.source.toLowerCase().includes(filterVal)) return;

        const now = new Date();
        const t = `${now.getHours().toString().padStart(2,'0')}:${now.getMinutes().toString().padStart(2,'0')}:${now.getSeconds().toString().padStart(2,'0')}`;

        const entry = document.createElement('div');
        entry.style.cssText = 'border-bottom:1px dashed #3a3000; padding: 5px 0; word-break:break-all;';
        
        const urlLine = document.createElement('div');
        urlLine.style.color = '#ff9900';
        urlLine.textContent = `[${t}] 📡 ${msg.source.substring(0, 100)}`;
        
        const bodyLine = document.createElement('pre');
        bodyLine.style.cssText = 'color:#ffee88; margin:2px 0 0 0; font-size:9px; white-space:pre-wrap; word-break:break-all;';
        bodyLine.textContent = msg.snippet;
        
        entry.appendChild(urlLine);
        entry.appendChild(bodyLine);
        eaaLog.appendChild(entry);

        if (eaaLog.children.length > 300) eaaLog.removeChild(eaaLog.firstChild);
        eaaLog.scrollTop = eaaLog.scrollHeight;
    }
    if (msg.action === "WS_STATUS") {
        const wsStatus = document.getElementById('ws-status');
        if (wsStatus) {
            wsStatus.textContent = msg.statusText;
            if (msg.status === "CONNECTED") {
                wsStatus.style.color = "#00ffaa";
            } else if (msg.status === "CONNECTING") {
                wsStatus.style.color = "#ffaa00";
            } else {
                wsStatus.style.color = "#ff5555";
            }
        }
    }
});

document.addEventListener('DOMContentLoaded', () => {
    const tokenInput = document.getElementById('token-input');
    const idsTextarea = document.getElementById('ids-input');
    const groupsTextarea = document.getElementById('groups-input');
    const delayInput = document.getElementById('delay-input');
    const startBtn = document.getElementById('start-btn');
    const exportBtn = document.getElementById('export-btn');
    const autoTokenBtn = document.getElementById('auto-token-btn');
    const tbody = document.getElementById('result-tbody');
    const progressArea = document.getElementById('progress-area');
    const barFill = document.getElementById('bar-fill');
    const statusText = document.getElementById('status-text');
    const tokenStatus = document.getElementById('token-status');

    // Sự kiện lọc log
    const logFilter = document.getElementById('log-filter');
    if (logFilter) {
        logFilter.addEventListener('input', (e) => {
            const query = e.target.value.toLowerCase();
            const entries = document.querySelectorAll('.log-entry');
            entries.forEach(entry => {
                if (entry.textContent.toLowerCase().includes(query)) {
                    entry.style.display = "block";
                } else {
                    entry.style.display = "none";
                }
            });
        });
    }

    const wsIpInput = document.getElementById('ws-ip-input');
    const wsConnectBtn = document.getElementById('ws-connect-btn');

    // Khôi phục dữ liệu đã lưu
    chrome.storage.local.get(['fb_token', 'fb_ids', 'fb_group_ids', 'fb_delay', 'ws_ip'], (res) => {
        if (res.fb_token) tokenInput.value = res.fb_token;
        if (res.fb_ids) idsTextarea.value = res.fb_ids;
        if (res.fb_group_ids && groupsTextarea) groupsTextarea.value = res.fb_group_ids;
        if (res.fb_delay) delayInput.value = res.fb_delay;
        if (res.ws_ip) {
            wsIpInput.value = res.ws_ip;
        } else {
            wsIpInput.value = "127.0.0.1";
        }
    });

    // Lắng nghe nút kết nối WebSocket
    if (wsConnectBtn) {
        wsConnectBtn.addEventListener('click', () => {
            const ip = wsIpInput?.value?.trim() || "";
            if (!ip) {
                alert('Vui lòng nhập IP WebSocket!');
                return;
            }
            chrome.storage.local.set({ ws_ip: ip }, () => {
                logDebug(`🔌 Kết nối lại WebSocket tới: ${ip}`);
                chrome.runtime.sendMessage({ action: "RECONNECT_WS", ip });
            });
        });
    }

    // Lấy trạng thái WebSocket hiện tại từ background
    chrome.runtime.sendMessage({ action: "GET_WS_STATUS" }, (response) => {
        if (response && response.statusText) {
            const wsStatus = document.getElementById('ws-status');
            if (wsStatus) {
                wsStatus.textContent = response.statusText;
                if (response.status === "CONNECTED") {
                    wsStatus.style.color = "#00ffaa";
                } else if (response.status === "CONNECTING") {
                    wsStatus.style.color = "#ffaa00";
                } else {
                    wsStatus.style.color = "#ff5555";
                }
            }
        }
    });

    // Hàm cập nhật trạng thái token
    function setTokenStatus(msg, cls) {
        tokenStatus.textContent = msg;
        tokenStatus.className = cls || '';
    }

    // Lấy token tự động từ background
    async function fetchTokenAutomatically() {
        autoTokenBtn.disabled = true;
        autoTokenBtn.textContent = '⏳ ĐANG LẤY...';
        setTokenStatus('🔄 Đang mở tab Instagram, vui lòng đăng nhập nếu cần...', 'spin');

        return new Promise((resolve, reject) => {
            chrome.runtime.sendMessage({ action: 'GET_INSTAGRAM_TOKEN' }, (response) => {
                autoTokenBtn.disabled = false;
                autoTokenBtn.textContent = '🔑 TỰ LẤY';
                if (chrome.runtime.lastError) {
                    setTokenStatus('❌ Lỗi: ' + chrome.runtime.lastError.message, 'err');
                    logDebug('Lỗi kết nối extension: ' + chrome.runtime.lastError.message);
                    reject(chrome.runtime.lastError);
                } else if (response && response.ok) {
                    tokenInput.value = response.token;
                    chrome.storage.local.set({ fb_token: response.token });
                    setTokenStatus('✅ Token lấy thành công!', 'ok');
                    logDebug('Lấy token thành công từ background: ' + response.token.substring(0, 20) + '...');
                    resolve(response.token);
                } else {
                    const errMsg = response ? response.error : 'Không có phản hồi';
                    setTokenStatus('❌ ' + errMsg, 'err');
                    logDebug('Lỗi khi lấy token: ' + errMsg);
                    reject(new Error(errMsg));
                }
            });
        });
    }

    autoTokenBtn.addEventListener('click', async () => {
        try {
            await fetchTokenAutomatically();
        } catch (e) { /* handled inside */ }
    });

    // Hàm trích xuất user/group ID từ input
    function extractIds(rawText, forceType = null) {
        const lines = rawText.split(/\r?\n/);
        const items = [];
        for (let line of lines) {
            line = line.trim();
            if (!line) continue;
            
            // Check if it is a group URL
            // Format: https://www.facebook.com/groups/1500392548479022/ or https://www.facebook.com/groups/some.name/
            const groupMatch = line.match(/\/groups\/([a-zA-Z0-9.]+)/);
            if (groupMatch) {
                items.push({
                    type: "group",
                    id: groupMatch[1]
                });
            } else {
                // standard user URL or ID
                const userMatch = line.match(/(?:id=|\/user\/|\/)(\d{7,15})/);
                if (userMatch) {
                    items.push({
                        type: forceType || "user",
                        id: userMatch[1]
                    });
                } else if (/^\d+$/.test(line)) {
                    items.push({
                        type: forceType || "user", // default to user for plain numbers unless forced
                        id: line
                    });
                }
            }
        }
        return items;
    }

    // Gọi Facebook Graph API cho từng ID và ghi traffic log đầy đủ
    async function fetchUserProfile(userId, token) {
        const fields = 'id,name,picture.width(2048).height(2048),gender,birthday,hometown,location,email';
        const url = `https://graph.facebook.com/v20.0/${userId}?fields=${encodeURIComponent(fields)}&access_token=${encodeURIComponent(token)}`;
        
        let responseData = null;
        let responseStatus = null;
        let responseHeaders = {};
        
        try {
            const resp = await fetch(url);
            responseStatus = resp.status;
            
            // Lấy headers
            for (const [key, value] of resp.headers.entries()) {
                responseHeaders[key] = value;
            }

            const text = await resp.text();
            try {
                responseData = JSON.parse(text);
            } catch (e) {
                responseData = text;
            }

            // Ghi log traffic đầy đủ payload & response
            logTraffic({
                source: "FB Graph API",
                url: url,
                method: "GET",
                requestHeaders: {
                    "Accept": "application/json",
                    "Content-Type": "application/json"
                },
                payload: null, // params sẽ được UI tự động phân tích từ URL
                status: responseStatus,
                responseHeaders: responseHeaders,
                responseBody: text
            });

            if (responseData.error) {
                throw new Error(`Graph API error ${responseData.error.code}: ${responseData.error.message}`);
            }

            return {
                type: "user",
                avatar: responseData.picture?.data?.url || `https://graph.facebook.com/v20.0/${userId}/picture?width=2048&height=2048&access_token=${encodeURIComponent(token)}`,
                id: responseData.id,
                name: responseData.name || 'N/A',
                gender: responseData.gender || 'N/A',
                birthday: responseData.birthday || 'N/A',
                hometown: responseData.hometown?.name || 'N/A',
                location: responseData.location?.name || 'N/A',
                email: responseData.email || 'N/A'
            };
        } catch (err) {
            if (!responseStatus) {
                // Fetch lỗi kết nối
                logTraffic({
                    source: "FB Graph API",
                    url: url,
                    method: "GET",
                    requestHeaders: {},
                    payload: null,
                    status: "FAILED",
                    responseHeaders: {},
                    responseBody: err.message
                });
            }
            throw err;
        }
    }

    // Gửi message cho background script để lấy thông tin Group
    function fetchGroupInfo(groupId, token) {
        return new Promise((resolve, reject) => {
            chrome.runtime.sendMessage({ action: "FETCH_GROUP_INFO", groupId, token }, (response) => {
                if (chrome.runtime.lastError) {
                    reject(new Error(chrome.runtime.lastError.message));
                } else if (response && response.ok) {
                    resolve(response.data);
                } else {
                    reject(new Error(response?.error || "Không thể lấy thông tin nhóm"));
                }
            });
        });
    }

    // Hiển thị một dòng kết quả
    function appendRow(obj) {
        const tr = document.createElement('tr');
        const fallbackUrl = obj.type === "group" 
            ? "https://www.facebook.com/images/groups/groups-default-cover-photo-2x.png"
            : `https://graph.facebook.com/${obj.id}/picture?type=large`;
            
        const displayName = obj.type === "group" 
            ? `<span style="color: #ff9900;">[NHÓM]</span> ${obj.name}`
            : `<strong>${obj.name}</strong>`;
            
        const displayGender = obj.type === "group"
            ? `<span style="color: #ff9900; font-weight: bold;">Quyền: ${obj.privacy || 'N/A'}</span>`
            : obj.gender;
            
        const displayBirthday = obj.type === "group" ? "Group" : obj.birthday;

        tr.innerHTML = `
            <td>
                <a href="${obj.avatar}" target="_blank" title="Click để xem ảnh gốc">
                    <img class="avatar-img" src="${obj.avatar}" onerror="this.onerror=null; this.src='${fallbackUrl}'">
                </a>
            </td>
            <td>${obj.id}</td>
            <td>${displayName}</td>
            <td>${displayGender}</td>
            <td>${displayBirthday}</td>
            <td>${obj.hometown || 'N/A'}</td>
            <td>${obj.location || 'N/A'}</td>
            <td>${obj.email || 'N/A'}</td>
        `;
        tbody.appendChild(tr);
    }

    function appendErrorRow(id, errorMsg) {
        const tr = document.createElement('tr');
        tr.innerHTML = `<td colspan="8" class="status-badge">❌ ID ${id}: ${errorMsg}</td>`;
        tbody.appendChild(tr);
    }

    startBtn.addEventListener('click', async () => {
        let token = tokenInput.value.trim();
        if (!token) {
            // Tự động lấy token nếu chưa có
            try {
                token = await fetchTokenAutomatically();
            } catch (e) {
                alert('Không thể lấy token. Vui lòng thử lại hoặc nhập thủ công.');
                return;
            }
        }

        const rawIds = idsTextarea.value;
        const rawGroups = groupsTextarea ? groupsTextarea.value : "";
        
        const userItems = extractIds(rawIds, "user");
        const groupItems = extractIds(rawGroups, "group");
        const items = [...userItems, ...groupItems];

        if (items.length === 0) {
            alert('Vui lòng nhập ít nhất một ID hoặc URL hợp lệ.');
            return;
        }

        const delay = parseInt(delayInput.value) || 500;

        // Lưu cache
        chrome.storage.local.set({ 
            fb_token: token, 
            fb_ids: rawIds, 
            fb_group_ids: rawGroups,
            fb_delay: delay 
        });

        // Reset UI
        tbody.innerHTML = '';
        scannedData = [];
        progressArea.style.display = 'block';
        exportBtn.style.display = 'none';
        barFill.style.width = '0%';

        const total = items.length;
        let successCount = 0;

        logDebug(`Bắt đầu tiến trình quét ${total} mục với delay ${delay}ms...`);

        for (let i = 0; i < total; i++) {
            const item = items[i];
            const percent = Math.round(((i + 1) / total) * 100);
            barFill.style.width = `${percent}%`;
            statusText.innerText = `Đang xử lý: ${i + 1}/${total} (${percent}%)`;
            
            if (item.type === "group") {
                logDebug(`Đang quét thông tin Group ID: ${item.id}...`);
                try {
                    const groupData = await fetchGroupInfo(item.id, token);
                    scannedData.push(groupData);
                    appendRow(groupData);
                    successCount++;
                    logDebug(`✅ Thành công Group: ${item.id} - ${groupData.name}`);
                } catch (err) {
                    console.error(err);
                    logDebug(`❌ Lỗi Group ID ${item.id}: ${err.message}`);
                    appendErrorRow(item.id, err.message);
                }
            } else {
                logDebug(`Đang gọi Graph API cho User ID: ${item.id}...`);
                try {
                    const profile = await fetchUserProfile(item.id, token);
                    scannedData.push(profile);
                    appendRow(profile);
                    successCount++;
                    logDebug(`✅ Thành công User ID: ${item.id} - ${profile.name}`);
                } catch (err) {
                    console.error(err);
                    logDebug(`❌ Lỗi User ID ${item.id}: ${err.message}`);
                    appendErrorRow(item.id, err.message);
                }
            }

            if (i < total - 1 && delay > 0) {
                await new Promise(r => setTimeout(r, delay));
            }
        }

        statusText.innerText = `Hoàn tất! Thành công: ${successCount}/${total}`;
        if (scannedData.length > 0) exportBtn.style.display = 'inline-block';
    });

    exportBtn.addEventListener('click', () => {
        if (scannedData.length === 0) return;
        const blob = new Blob([JSON.stringify(scannedData, null, 2)], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `instagram_scan_${Date.now()}.json`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
    });

    // Kiểm tra token có sẵn không
    chrome.runtime.sendMessage({ action: 'CHECK_TOKEN' }, (res) => {
        if (res && res.token && !res.expired) {
            tokenInput.value = res.token;
            setTokenStatus(`✅ Token có sẵn (còn hiệu lực)`, 'ok');
        } else if (res && res.token) {
            setTokenStatus(`⚠️ Token đã hết hạn (hơn 55 ngày) – hãy lấy mới`, 'err');
        } else {
            setTokenStatus('Chưa có token – nhấn "TỰ LẤY" để lấy', '');
        }
    });
});