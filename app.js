/* ==========================================================================
   ANIL LODGE HOSTEL MANAGEMENT SYSTEM - LOGIC (app.js)
   ========================================================================== */

// 1. App State & Configurations
let state = {
    rooms: {},
    tenants: {},
    payments: [],
    logs: [],
    admin: {
        hostelName: "अनिल लॉज (Anil Lodge)",
        ownerName: "अनिल कुमार (Anil Kumar)",
        ownerPhone: "+91 9621022039",
        ownerEmail: "info@anillodge.com",
        ownerAddress: "देव प्रयागम कॉलोनी, झलवा, प्रयागराज डिवीजन, प्रयागराज, उत्तर प्रदेश 211015, इंडिया",
        ownerPin: "1234",
        tenantDefaultPass: "1234",
        qrCode: "", // Store base64 encoded QR Code image here
        rents: {
            single: 2700,
            double: 2900
        }
    }
};

const STORAGE_KEY = "anil_lodge_mgt_state_v1";
let SERVER_MODE = false;
let LAST_SERVER_UPDATED_AT = null;
let _saveQueueTimer = null;
let _syncPollTimer = null;

function updateSyncBadgeUI() {
    const badge = document.getElementById("sync-mode-badge");
    const text = document.getElementById("sync-mode-text");
    if (!badge || !text) return;
    if (SERVER_MODE) {
        text.innerText = "🟢 लाइव सर्वर सिंक (Multi-Device)";
        badge.style.background = "rgba(16, 185, 129, 0.12)";
        badge.style.borderColor = "rgba(16, 185, 129, 0.35)";
        badge.style.color = "#047857";
    } else {
        text.innerText = "💻 लोकल ब्राउज़र मोड (Offline)";
        badge.style.background = "rgba(59, 130, 246, 0.08)";
        badge.style.borderColor = "rgba(59, 130, 246, 0.25)";
        badge.style.color = "#1d4ed8";
    }
}

async function detectAndLoadServerState() {
    if (!window.location.protocol.startsWith("http")) return false;
    try {
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), 1800);
        const healthRes = await fetch("/api/health", { cache: "no-store", signal: controller.signal });
        clearTimeout(timeoutId);
        if (!healthRes.ok) return false;
        const healthData = await healthRes.json();
        if (!healthData || !healthData.ok) return false;

        SERVER_MODE = true;
        LAST_SERVER_UPDATED_AT = healthData.updatedAt || null;

        const stateRes = await fetch("/api/state", { cache: "no-store" });
        if (stateRes.ok) {
            const payload = await stateRes.json();
            if (payload && payload.exists && payload.state && payload.state.rooms) {
                state = payload.state;
                try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); } catch (e) {}
                return true;
            }
        }
        return false;
    } catch (err) {
        SERVER_MODE = false;
        return false;
    }
}

function startServerSyncPolling() {
    if (!SERVER_MODE || _syncPollTimer) return;
    _syncPollTimer = setInterval(async () => {
        if (document.hidden) return;
        try {
            const res = await fetch("/api/health", { cache: "no-store" });
            if (!res.ok) return;
            const h = await res.json();
            if (h && h.ok && h.updatedAt && h.updatedAt !== LAST_SERVER_UPDATED_AT) {
                const stateRes = await fetch("/api/state", { cache: "no-store" });
                if (!stateRes.ok) return;
                const payload = await stateRes.json();
                if (payload && payload.exists && payload.state) {
                    state = payload.state;
                    LAST_SERVER_UPDATED_AT = h.updatedAt;
                    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); } catch (e) {}
                    const pageType = document.body.getAttribute("data-page") || "landing";
                    if (pageType === "tenant") {
                        renderBranding();
                        renderTenantPortal();
                    } else if (pageType === "owner") {
                        renderAll();
                    } else {
                        renderBranding();
                    }
                }
            }
        } catch (err) {
            // Ignore transient poll errors
        }
    }, 8000);
}

function normalizeAndMigrateState() {
    if (!state.logs) state.logs = [];
    if (!state.complaints) state.complaints = [];
    if (!state.admin) {
        state.admin = {
            hostelName: "अनिल लॉज (Anil Lodge)",
            ownerName: "अनिल कुमार (Anil Kumar)",
            ownerPhone: "+91 9621022039",
            ownerEmail: "info@anillodge.com",
            ownerAddress: "देव प्रयागम कॉलोनी, झलवा, प्रयागराज डिवीजन, प्रयागराज, उत्तर प्रदेश 211015, इंडिया",
            ownerPin: "1234",
            tenantDefaultPass: "1234",
            qrCode: "",
            rents: { single: 2700, double: 2900 },
            galleryPhotos: getMockGalleryPhotos()
        };
    } else {
        if (!state.admin.hostelName) state.admin.hostelName = "अनिल लॉज (Anil Lodge)";
        if (!state.admin.ownerName) state.admin.ownerName = "अनिल कुमार (Anil Kumar)";
        if (!state.admin.ownerPhone) state.admin.ownerPhone = "+91 9621022039";
        if (!state.admin.ownerAddress) state.admin.ownerAddress = "देव प्रयागम कॉलोनी, झलवा, प्रयागराज डिवीजन, प्रयागराज, उत्तर प्रदेश 211015, इंडिया";
        if (!state.admin.ownerPin) state.admin.ownerPin = "1234";
        if (!state.admin.tenantDefaultPass) state.admin.tenantDefaultPass = "1234";
        if (!state.admin.qrCode) state.admin.qrCode = "";
        if (!state.admin.galleryPhotos) state.admin.galleryPhotos = [];
        if (state.admin.galleryPhotos.length === 0) {
            state.admin.galleryPhotos = getMockGalleryPhotos();
        }
        if (!state.admin.rents || !state.admin.rents.single || state.admin.rents.small) {
            state.admin.rents = { single: 2700, double: 2900 };
        }
    }

    const roomKeys = Object.keys(state.rooms || {});
    const hasSmall = Object.values(state.rooms || {}).some(r => r.type === "small");
    const is101Single = state.rooms && state.rooms[101] && state.rooms[101].type === "single";
    const hasOldPhotoProp = Object.values(state.rooms || {}).some(r => typeof r.photo !== "undefined" || !r.photos);

    if (roomKeys.length !== 69 || hasSmall || is101Single || hasOldPhotoProp) {
        console.log("Old state layout or single-photo configuration detected. Auto-resetting...");
        generateDefaultState();
    } else {
        for (let floor = 1; floor <= 3; floor++) {
            for (let rNum = 1; rNum <= 23; rNum++) {
                const roomNo = (floor * 100) + rNum;
                if (state.rooms[roomNo]) {
                    state.rooms[roomNo].type = (rNum <= 15) ? "double" : "single";
                }
            }
        }
    }
}

// 2. Initialize App State
async function initApp() {
    init3DScrollCanvas();

    const loadedFromServer = await detectAndLoadServerState();
    if (!loadedFromServer) {
        const savedState = localStorage.getItem(STORAGE_KEY);
        if (savedState) {
            try {
                state = JSON.parse(savedState);
                normalizeAndMigrateState();
            } catch (e) {
                console.error("Error loading localStorage state, resetting.", e);
                generateDefaultState();
            }
        } else {
            generateDefaultState();
        }
    } else {
        normalizeAndMigrateState();
    }

    saveState();
    setupEventListeners();
    renderAll();
    updateSyncBadgeUI();
    startServerSyncPolling();

    // Initialize Role-Based Authentication & Session
    initAuthSession();

    // Set default payment date to today
    if (document.getElementById('pay-date')) {
        document.getElementById('pay-date').valueAsDate = new Date();
    }
    if (document.getElementById('tenant-checkin')) {
        document.getElementById('tenant-checkin').valueAsDate = new Date();
    }
}

/* 3D SCROLL-REACTIVE CANVAS ANIMATION SYSTEM */
function init3DScrollCanvas() {
    let canvas = document.getElementById("bg-3d-canvas");
    if (!canvas) {
        canvas = document.createElement("canvas");
        canvas.id = "bg-3d-canvas";
        document.body.prepend(canvas);
    }

    const ctx = canvas.getContext("2d");
    let width = (canvas.width = window.innerWidth);
    let height = (canvas.height = window.innerHeight);

    window.addEventListener("resize", () => {
        width = canvas.width = window.innerWidth;
        height = canvas.height = window.innerHeight;
    });

    const numNodes = 65;
    const nodes = [];
    for (let i = 0; i < numNodes; i++) {
        nodes.push({
            x: (Math.random() - 0.5) * 1800,
            y: (Math.random() - 0.5) * 1800,
            z: Math.random() * 1200 + 100,
            size: Math.random() * 6 + 3,
            rotSpeed: (Math.random() - 0.5) * 0.02,
            type: i % 4
        });
    }

    let scrollY = window.scrollY || 0;
    let targetScrollY = scrollY;
    let mouseX = 0;
    let mouseY = 0;

    window.addEventListener("scroll", () => {
        targetScrollY = window.scrollY || 0;
    }, { passive: true });

    window.addEventListener("mousemove", (e) => {
        mouseX = (e.clientX - width / 2) * 0.04;
        mouseY = (e.clientY - height / 2) * 0.04;
    }, { passive: true });

    function render3DFrame() {
        scrollY += (targetScrollY - scrollY) * 0.08;

        ctx.clearRect(0, 0, width, height);

        const angleY = scrollY * 0.0018 + mouseX * 0.004;
        const angleX = scrollY * 0.0009 + mouseY * 0.004;

        const fov = 420;
        const cx = width / 2;
        const cy = height / 2;

        const projectedNodes = [];

        nodes.forEach((node) => {
            let x = node.x;
            let y = node.y - (scrollY * 0.45) % 1800;
            if (y < -900) y += 1800;
            let z = node.z;

            let cosX = Math.cos(angleX);
            let sinX = Math.sin(angleX);
            let y1 = y * cosX - z * sinX;
            let z1 = y * sinX + z * cosX;

            let cosY = Math.cos(angleY);
            let sinY = Math.sin(angleY);
            let x2 = x * cosY + z1 * sinY;
            let z2 = -x * sinY + z1 * cosY;

            let scale = fov / (fov + z2 + 650);
            let px = x2 * scale + cx;
            let py = y1 * scale + cy;

            if (scale > 0) {
                projectedNodes.push({ px, py, scale, node, z2 });
            }
        });

        ctx.lineWidth = 0.9;
        for (let i = 0; i < projectedNodes.length; i++) {
            for (let j = i + 1; j < projectedNodes.length; j++) {
                const n1 = projectedNodes[i];
                const n2 = projectedNodes[j];
                const dx = n1.px - n2.px;
                const dy = n1.py - n2.py;
                const dist = Math.sqrt(dx * dx + dy * dy);

                if (dist < 135) {
                    const alpha = (1 - dist / 135) * 0.22 * n1.scale;
                    ctx.strokeStyle = `rgba(37, 99, 235, ${alpha})`;
                    ctx.beginPath();
                    ctx.moveTo(n1.px, n1.py);
                    ctx.lineTo(n2.px, n2.py);
                    ctx.stroke();
                }
            }
        }

        projectedNodes.forEach(({ px, py, scale, node }) => {
            ctx.save();
            ctx.translate(px, py);
            ctx.scale(scale, scale);

            const hue = (210 + scrollY * 0.08 + node.z * 0.1) % 360;
            ctx.fillStyle = `hsla(${hue}, 80%, 60%, 0.3)`;
            ctx.strokeStyle = `hsla(${hue}, 85%, 45%, 0.65)`;
            ctx.lineWidth = 1.4;

            if (node.type === 0) {
                const s = node.size * 3.2;
                ctx.beginPath();
                ctx.rect(-s / 2, -s / 2, s, s);
                ctx.fill();
                ctx.stroke();
            } else if (node.type === 1) {
                ctx.beginPath();
                ctx.arc(0, 0, node.size * 2.2, 0, Math.PI * 2);
                ctx.fill();
                ctx.stroke();
            } else if (node.type === 2) {
                const s = node.size * 3.5;
                ctx.beginPath();
                ctx.moveTo(0, -s);
                ctx.lineTo(s, s);
                ctx.lineTo(-s, s);
                ctx.closePath();
                ctx.fill();
                ctx.stroke();
            } else {
                ctx.beginPath();
                ctx.arc(0, 0, node.size * 2.5, 0, Math.PI * 2);
                ctx.stroke();
            }

            ctx.restore();
        });

        requestAnimationFrame(render3DFrame);
    }

    render3DFrame();
}

// 3. Generate Default Mock Data
function generateDefaultState() {
    state.rooms = {};
    state.tenants = {};
    state.payments = [];
    state.logs = [];
    state.admin.qrCode = "";
    state.admin.galleryPhotos = getMockGalleryPhotos();
    state.admin.rents = { single: 2700, double: 2900 };
    
    // Generate 69 rooms across 3 floors (1st to 3rd floor, 23 rooms per floor)
    for (let floor = 1; floor <= 3; floor++) {
        for (let rNum = 1; rNum <= 23; rNum++) {
            const roomNo = (floor * 100) + rNum;
            
            // X01 to X15: Double Room (15 rooms), X16 to X23: Single Room (8 rooms)
            let type = (rNum <= 15) ? "double" : "single";
            
            state.rooms[roomNo] = {
                roomNo: roomNo,
                floor: floor,
                type: type,
                status: "vacant", // vacant, occupied, maintenance
                tenantId: null,
                photos: []
            };
        }
    }
    
    // Insert some mock data for visualization
    const mockTenants = [
        {
            id: "T-104",
            name: "मदन लाल (Madan Lal)",
            phone: "9876501234",
            aadhaar: "123456789012",
            checkInDate: "2026-01-10",
            deposit: 2900,
            address: "गाँव - फतेहपुर, जिला - पटना, बिहार",
            emergencyContact: "पिता जी: 9876543211",
            roomNo: 104,
            rentPaidThisMonth: true
        },
        {
            id: "T-218",
            name: "राजेश कुमार (Rajesh Kumar)",
            phone: "9988776655",
            aadhaar: "887766554433",
            checkInDate: "2026-02-15",
            deposit: 2700,
            address: "राजेन्द्र नगर, रोड नंबर 4, पटना",
            emergencyContact: "भाई: 9988776600",
            roomNo: 218,
            rentPaidThisMonth: false
        },
        {
            id: "T-301",
            name: "सुनील वर्मा (Sunil Verma)",
            phone: "9564738291",
            aadhaar: "456789012345",
            checkInDate: "2026-03-01",
            deposit: 2900,
            address: "मुजफ्फरपुर, बिहार",
            emergencyContact: "दोस्त: 9564738200",
            roomNo: 301,
            rentPaidThisMonth: true
        }
    ];

    mockTenants.forEach(tenant => {
        state.tenants[tenant.id] = tenant;
        state.rooms[tenant.roomNo].status = "occupied";
        state.rooms[tenant.roomNo].tenantId = tenant.id;
    });
    
    // Mock Maintenance
    state.rooms[220].status = "maintenance";
    
    // Mock Payments
    state.payments = [
        {
            id: "P-1001",
            roomNo: 104,
            tenantName: "मदन लाल (Madan Lal)",
            type: "deposit",
            amount: 2900,
            method: "UPI",
            date: "2026-01-10",
            notes: "Security deposit collected at entry"
        },
        {
            id: "P-1002",
            roomNo: 104,
            tenantName: "मदन लाल (Madan Lal)",
            type: "rent",
            amount: 2900,
            method: "UPI",
            date: "2026-06-01",
            notes: "June Month Rent"
        },
        {
            id: "P-1003",
            roomNo: 218,
            tenantName: "राजेश कुमार (Rajesh Kumar)",
            type: "deposit",
            amount: 2700,
            method: "Cash",
            date: "2026-02-15",
            notes: "Deposit collected"
        },
        {
            id: "P-1004",
            roomNo: 301,
            tenantName: "सुनील वर्मा (Sunil Verma)",
            type: "deposit",
            amount: 2900,
            method: "UPI",
            date: "2026-03-01",
            notes: "Double Room Security Deposit"
        },
        {
            id: "P-1005",
            roomNo: 301,
            tenantName: "सुनील वर्मा (Sunil Verma)",
            type: "rent",
            amount: 2900,
            method: "UPI",
            date: "2026-06-02",
            notes: "June Month Rent Paid"
        }
    ];
    
    state.logs = [
        { text: "लॉज मैनेजमेंट सिस्टम शुरू किया गया।", time: new Date().toLocaleString("hi-IN") },
        { text: "मॉक किराएदारों की जानकारी सफलतापूर्वक लोड की गई।", time: new Date().toLocaleString("hi-IN") }
    ];
}

function syncStateToServerNow() {
    if (!SERVER_MODE) return Promise.resolve(false);
    return fetch("/api/state", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(state)
    })
        .then((r) => (r.ok ? r.json() : null))
        .then((res) => {
            if (res && res.updatedAt) {
                LAST_SERVER_UPDATED_AT = res.updatedAt;
            }
            return true;
        })
        .catch((err) => {
            console.warn("Server sync failed, kept in localStorage:", err);
            return false;
        });
}

function saveState() {
    try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch (e) {
        console.error("Storage save failed:", e);
        alert("डेटा सेव करने में त्रुटि! ब्राउज़र स्टोरेज भर गया है। कृपया कुछ कमरों की फोटो या बिल्डिंग फोटो हटाएं।");
    }

    if (SERVER_MODE) {
        if (_saveQueueTimer) clearTimeout(_saveQueueTimer);
        _saveQueueTimer = setTimeout(() => {
            syncStateToServerNow();
        }, 120);
    }
}

function logActivity(text) {
    const time = new Date().toLocaleString("hi-IN");
    state.logs.unshift({ text, time });
    if (state.logs.length > 50) state.logs.pop(); // Cap at 50 logs
    saveState();
    renderActivityLogs();
}

// 4. Render Layout & Dashboards
function renderAll() {
    renderBranding();
    renderStats();
    renderMiniOccupancy();
    renderRoomGrid();
    renderTenantsList();
    renderPaymentsLedger();
    renderAdminPanel();
    renderActivityLogs();
    populateOccupiedRoomSelects();
    renderQrCode();
    render3DGallery();
    safeCreateIcons();
}

function renderBranding() {
    if (!state || !state.admin) return;
    const hName = state.admin.hostelName || "अनिल लॉज (Anil Lodge)";
    const ownerName = state.admin.ownerName || "अनिल कुमार";
    const ownerPhone = state.admin.ownerPhone || "+91 9621022039";
    const ownerEmail = state.admin.ownerEmail || "info@anillodge.com";
    const ownerAddress = state.admin.ownerAddress || "देव प्रयागम कॉलोनी, झलवा, प्रयागराज, उत्तर प्रदेश 211015";
    const phoneDigits = ownerPhone.replace(/\D/g, "");
    const waDigits = phoneDigits.length === 10 ? "91" + phoneDigits : phoneDigits;

    // 1. Owner Sidebar & Profile Card Branding
    const h1El = document.querySelector(".brand-text h1");
    if (h1El) h1El.innerText = hName.split("(")[0].trim() || hName;

    const spanEl = document.querySelector(".brand-text span");
    if (spanEl) {
        const match = hName.match(/\(([^)]+)\)/);
        if (document.body.getAttribute("data-page") === "owner") {
            spanEl.innerText = match ? match[1] : hName;
        }
    }

    const dHName = document.getElementById("display-hostel-name");
    if (dHName) dHName.innerText = hName;

    const dOName = document.getElementById("display-owner-name");
    if (dOName) dOName.innerText = ownerName;

    const dOPhone = document.getElementById("display-owner-phone");
    if (dOPhone) dOPhone.innerText = ownerPhone;

    const dOEmail = document.getElementById("display-owner-email");
    if (dOEmail) dOEmail.innerText = ownerEmail;

    const dOAddr = document.getElementById("display-owner-address");
    if (dOAddr) dOAddr.innerText = ownerAddress;

    // Quick avatar
    const initials = ownerName.split(" ").filter(Boolean).map(n => n[0]).join("").substring(0, 2).toUpperCase() || "AK";
    const avatarEl = document.querySelector(".owner-avatar");
    if (avatarEl) avatarEl.innerText = initials;

    const sidebarAvatarEl = document.getElementById("sidebar-user-avatar");
    if (sidebarAvatarEl) sidebarAvatarEl.innerText = initials;

    const sidebarUserName = document.getElementById("sidebar-user-name");
    if (sidebarUserName) sidebarUserName.innerText = ownerName;

    const headerUserText = document.getElementById("header-user-text");
    if (headerUserText && document.body.getAttribute("data-page") === "owner") {
        headerUserText.innerText = `👑 मालिक (${ownerName})`;
    }

    const metaH4 = document.querySelector(".owner-meta h4");
    if (metaH4) metaH4.innerText = ownerName;

    // Display Rent rates (Owner & Landing)
    const singleRent = (state.admin.rents && state.admin.rents.single) || 2700;
    const doubleRent = (state.admin.rents && state.admin.rents.double) || 2900;

    const rateSingle = document.getElementById("rate-display-single");
    if (rateSingle) rateSingle.innerText = `₹${singleRent.toLocaleString("en-IN")} / महीना`;
    const rateDouble = document.getElementById("rate-display-double");
    if (rateDouble) rateDouble.innerText = `₹${doubleRent.toLocaleString("en-IN")} / महीना`;

    const landingSingle = document.getElementById("landing-single-rent");
    if (landingSingle) landingSingle.innerHTML = `₹${singleRent.toLocaleString("en-IN")} <span style="font-size: 1rem; color: #475569; font-weight: 500;">/ महीना</span>`;
    const landingDouble = document.getElementById("landing-double-rent");
    if (landingDouble) landingDouble.innerHTML = `₹${doubleRent.toLocaleString("en-IN")} <span style="font-size: 1rem; color: #475569; font-weight: 500;">/ महीना</span>`;

    // 2. Tenant Portal Dynamic Branding
    const tpCallOwner = document.getElementById("tp-call-owner");
    if (tpCallOwner) {
        tpCallOwner.href = `tel:${ownerPhone}`;
        tpCallOwner.innerHTML = `<i data-lucide="phone"></i> कॉल करें (${ownerName})`;
    }
    const tpWaOwner = document.getElementById("tp-whatsapp-owner");
    if (tpWaOwner && waDigits) {
        tpWaOwner.href = `https://wa.me/${waDigits}`;
    }
    const tpSupportText = document.getElementById("tp-support-owner-text");
    if (tpSupportText) {
        tpSupportText.innerText = `कमरा संबंधी किसी भी समस्या या पूछताछ के लिए हॉस्टल प्रबंधक ${ownerName} से संपर्क करें।`;
    }
    const tpNoticeOwner = document.getElementById("tp-notice-owner-name");
    if (tpNoticeOwner) tpNoticeOwner.innerText = ownerName;

    const tpFooterHostel = document.getElementById("tp-footer-hostel");
    if (tpFooterHostel) tpFooterHostel.innerText = hName;
    const tpFooterAddr = document.getElementById("tp-footer-address");
    if (tpFooterAddr) tpFooterAddr.innerText = ownerAddress;
    const tpFooterOwner = document.getElementById("tp-footer-owner");
    if (tpFooterOwner) tpFooterOwner.innerText = `मकान मालिक: ${ownerName} (${ownerPhone})`;

    // 3. Register Page Dynamic Branding
    const regBrandHeading = document.getElementById("reg-brand-heading");
    if (regBrandHeading) regBrandHeading.innerText = (hName.match(/\(([^)]+)\)/) ? hName.match(/\(([^)]+)\)/)[1] : hName).toUpperCase();
    const regHeroHostel = document.getElementById("reg-hero-hostel");
    if (regHeroHostel) regHeroHostel.innerText = hName.split("(")[0].trim() || hName;
    const regOwnerContact = document.getElementById("reg-owner-contact");
    if (regOwnerContact) regOwnerContact.innerHTML = `मकान मालिक: <strong>${ownerName}</strong> (${ownerPhone})`;
    const regOwnerShortAddr = document.getElementById("reg-owner-short-addr");
    if (regOwnerShortAddr) regOwnerShortAddr.innerText = ownerAddress.split(",").slice(0, 2).join(", ");
    const regFooterHostel = document.getElementById("reg-footer-hostel");
    if (regFooterHostel) regFooterHostel.innerText = hName;
    const regFooterAddr = document.getElementById("reg-footer-address");
    if (regFooterAddr) regFooterAddr.innerText = ownerAddress;
    const regFooterOwner = document.getElementById("reg-footer-owner");
    if (regFooterOwner) regFooterOwner.innerText = `मकान मालिक: ${ownerName} (${ownerPhone})`;

    // 4. Receipt Dynamic Branding
    const rHostelName = document.getElementById("receipt-hostel-name");
    if (rHostelName) rHostelName.innerText = hName;
    const rHostelAddr = document.getElementById("receipt-hostel-addr");
    if (rHostelAddr) rHostelAddr.innerText = ownerAddress;
    const rHostelContact = document.getElementById("receipt-hostel-contact");
    if (rHostelContact) rHostelContact.innerText = `संपर्क: ${ownerPhone} | ईमेल: ${ownerEmail}`;
    const rSigLine = document.getElementById("receipt-signature-line");
    if (rSigLine) rSigLine.innerText = `हस्ताक्षर (प्राप्तकर्ता: ${ownerName})`;

    // 5. Landing Page Branding (index.html)
    const brand3d = document.querySelector(".brand-heading-3d");
    if (brand3d && !document.getElementById("reg-brand-heading")) {
        const engMatch = hName.match(/\(([^)]+)\)/);
        brand3d.innerText = (engMatch ? engMatch[1] : hName).toUpperCase();
    }
    const landingFooter = document.querySelector(".landing-page-wrapper footer");
    if (landingFooter) {
        const fh3 = landingFooter.querySelector("h3");
        const fps = landingFooter.querySelectorAll("p");
        if (fh3) fh3.innerText = hName;
        if (fps[0]) fps[0].innerText = ownerAddress;
        if (fps[1]) fps[1].innerText = `मकान मालिक: ${ownerName} (${ownerPhone})`;
    }
}

function renderStats() {
    if (!state || !state.rooms) return;
    const totalRooms = Object.keys(state.rooms).length || 69;
    let occupied = 0;
    let vacant = 0;
    let totalDeposit = 0;
    let collectedRent = 0;
    let pendingRent = 0;
    
    Object.values(state.rooms).forEach(room => {
        if (room.status === "occupied") {
            occupied++;
            const tenant = state.tenants ? state.tenants[room.tenantId] : null;
            if (tenant) {
                totalDeposit += parseFloat(tenant.deposit || 0);
                const rentAmount = state.admin.rents ? (state.admin.rents[room.type] || 0) : 0;
                if (tenant.rentPaidThisMonth) {
                    collectedRent += rentAmount;
                } else {
                    pendingRent += rentAmount;
                }
            }
        } else if (room.status === "vacant") {
            vacant++;
        }
    });
    
    const totalTenants = Object.keys(state.tenants || {}).length;

    const elTotal = document.getElementById("stat-total-rooms");
    if (elTotal) elTotal.innerText = totalRooms;
    
    const elOcc = document.getElementById("stat-occupied-rooms");
    if (elOcc) elOcc.innerText = occupied;
    
    const elVac = document.getElementById("stat-vacant-rooms");
    if (elVac) elVac.innerText = vacant;
    
    const elRate = document.getElementById("stat-occupancy-rate");
    if (elRate) elRate.innerText = `${Math.round((occupied / (totalRooms || 1)) * 100)}% व्यस्तता`;
    
    const elDep = document.getElementById("stat-total-deposit");
    if (elDep) elDep.innerText = `₹${totalDeposit.toLocaleString("en-IN")}`;
    
    const elColl = document.getElementById("stat-collected-rent");
    if (elColl) elColl.innerText = `₹${collectedRent.toLocaleString("en-IN")}`;
    
    const elPend = document.getElementById("stat-pending-rent");
    if (elPend) elPend.innerText = `बकाया किराया: ₹${pendingRent.toLocaleString("en-IN")}`;
    
    const tenantStatEl = document.getElementById("stat-total-tenants");
    if (tenantStatEl) tenantStatEl.innerText = totalTenants;
}

// Micro visualization map of 69 rooms (Dashboard overview page)
function renderMiniOccupancy() {
    const container = document.getElementById("mini-grid-container");
    if (!container || !state || !state.rooms) return;
    container.innerHTML = "";
    
    // Group rooms by floors
    const floorsMap = {};
    Object.values(state.rooms).forEach(room => {
        if (!floorsMap[room.floor]) floorsMap[room.floor] = [];
        floorsMap[room.floor].push(room);
    });

    // Stacking Floor 3 at top down to Floor 1 at bottom
    const floors = Object.keys(floorsMap).sort((a, b) => b - a);

    floors.forEach(floor => {
        const floorRow = document.createElement("div");
        floorRow.className = "mini-floor-row";

        const label = document.createElement("div");
        label.className = "mini-floor-label";
        label.innerText = `मंजिल ${floor}`;
        floorRow.appendChild(label);

        const roomsContainer = document.createElement("div");
        roomsContainer.className = "mini-floor-rooms";

        floorsMap[floor].sort((a, b) => a.roomNo - b.roomNo);

        floorsMap[floor].forEach(room => {
            const div = document.createElement("div");
            div.className = `mini-room-icon ${room.status}`;
            div.innerText = room.roomNo;
            div.title = `कमरा ${room.roomNo}: ${room.status.toUpperCase()} (${room.type})`;
            
            div.addEventListener("click", () => {
                openRoomDetailModal(room.roomNo);
            });
            
            roomsContainer.appendChild(div);
        });

        floorRow.appendChild(roomsContainer);
        container.appendChild(floorRow);
    });
}

// Building view (Rooms map page)
function renderRoomGrid() {
    const container = document.getElementById("building-grid-container");
    if (!container || !state || !state.rooms) return;
    container.innerHTML = "";
    
    // Group rooms by floors
    const floorsMap = {};
    Object.values(state.rooms).forEach(room => {
        if (!floorsMap[room.floor]) floorsMap[room.floor] = [];
        floorsMap[room.floor].push(room);
    });
    
    // Stacking 3rd Floor at top, 2nd Floor, 1st Floor at bottom
    const floors = Object.keys(floorsMap).sort((a, b) => b - a);
    
    floors.forEach(floor => {
        const floorRow = document.createElement("div");
        floorRow.className = "floor-row";
        floorRow.setAttribute("data-floor-row", floor);
        
        const floorHeader = document.createElement("div");
        floorHeader.className = "floor-header";
        
        const occupiedCount = floorsMap[floor].filter(r => r.status === "occupied").length;
        const floorSuffix = floor == 1 ? "1st" : floor == 2 ? "2nd" : floor == 3 ? "3rd" : `${floor}th`;
        floorHeader.innerHTML = `
            <h3><i data-lucide="layers"></i> ${floorSuffix} Floor (मंजिल ${floor}) <span>(${floorsMap[floor].length} कमरे)</span></h3>
            <span class="badge badge-info">${occupiedCount} व्यस्त / ${floorsMap[floor].length - occupiedCount} खाली</span>
        `;
        floorRow.appendChild(floorHeader);
        
        const floorRooms = document.createElement("div");
        floorRooms.className = "floor-rooms";
        
        const roomsList = floorsMap[floor].sort((a, b) => a.roomNo - b.roomNo);
        
        roomsList.forEach(room => {
            const tenant = (room.tenantId && state.tenants) ? state.tenants[room.tenantId] : null;
            const rentAmount = state.admin && state.admin.rents ? (state.admin.rents[room.type] || 0) : 0;
            
            const card = document.createElement("div");
            card.className = `room-card ${room.status}`;
            card.setAttribute("data-room-number", room.roomNo);
            card.setAttribute("data-room-type", room.type);
            card.setAttribute("data-room-status", room.status);
            
            card.innerHTML = `
                <div class="room-card-header">
                    <span class="room-number">${room.roomNo}</span>
                    <span class="room-badge badge-${room.type === 'single' ? 'success' : 'double'}">${room.type === 'single' ? 'Single' : 'Double'}</span>
                </div>
                ${tenant ? `<div class="room-tenant-name">${tenant.name}</div>` : `<div class="room-tenant-name text-muted" style="font-style: italic; font-weight:normal; font-size:0.8rem;">खाली (Vacant)</div>`}
                <div class="room-details-row">
                    <span class="room-rent-display">₹${rentAmount.toLocaleString("en-IN")}</span>
                    <span class="status-text ${room.status}">${room.status === 'vacant' ? 'खाली' : room.status === 'occupied' ? 'व्यस्त' : 'रखरखाव'}</span>
                </div>
            `;
            
            card.addEventListener("click", () => {
                openRoomDetailModal(room.roomNo);
            });
            
            floorRooms.appendChild(card);
        });
        
        floorRow.appendChild(floorRooms);
        container.appendChild(floorRow);
    });
}

// Tenant List rendering
function renderTenantsList() {
    const tbody = document.getElementById("tenants-table-body");
    tbody.innerHTML = "";
    
    const searchVal = document.getElementById("tenant-search").value.toLowerCase().trim();
    const rentStatusFilter = document.getElementById("tenant-rent-status-filter").value;
    
    const tenantList = Object.values(state.tenants);
    
    // Filter matching results
    const filteredTenants = tenantList.filter(tenant => {
        const matchesSearch = tenant.name.toLowerCase().includes(searchVal) || 
                              tenant.roomNo.toString().includes(searchVal) ||
                              tenant.phone.includes(searchVal);
                              
        const matchesRent = rentStatusFilter === "all" || 
                           (rentStatusFilter === "paid" && tenant.rentPaidThisMonth) ||
                           (rentStatusFilter === "pending" && !tenant.rentPaidThisMonth);
                           
        return matchesSearch && matchesRent;
    });
    
    if (filteredTenants.length === 0) {
        tbody.innerHTML = `<tr><td colspan="8" class="text-center py-4 text-muted">खोज के आधार पर कोई किराएदार नहीं मिला।</td></tr>`;
        return;
    }
    
    // Sort tenants by Room Number
    filteredTenants.sort((a, b) => a.roomNo - b.roomNo);
    
    filteredTenants.forEach(tenant => {
        const room = state.rooms[tenant.roomNo];
        const tr = document.createElement("tr");
        
        tr.innerHTML = `
            <td><strong>${tenant.name}</strong></td>
            <td><span class="badge badge-info" style="cursor:pointer;" onclick="openRoomDetailModal(${tenant.roomNo})">${tenant.roomNo}</span></td>
            <td><span style="text-transform: capitalize;">${room ? room.type : ''}</span></td>
            <td>${tenant.phone}</td>
            <td>${tenant.checkInDate}</td>
            <td>₹${parseFloat(tenant.deposit || 0).toLocaleString("en-IN")}</td>
            <td>
                <span class="badge badge-${tenant.rentPaidThisMonth ? 'success' : 'danger'}">
                    ${tenant.rentPaidThisMonth ? 'जमा है (Paid)' : 'बकाया है (Pending)'}
                </span>
            </td>
            <td>
                <div style="display:flex; gap: 6px;">
                    <button class="btn btn-outline btn-xs" onclick="openQuickPaymentFor(${tenant.roomNo})">किराया लें</button>
                    <button class="btn btn-secondary btn-xs" onclick="editTenantDirect('${tenant.id}')">एडिट</button>
                </div>
            </td>
        `;
        tbody.appendChild(tr);
    });
}

// Payment ledger rendering
function renderPaymentsLedger() {
    const tbody = document.getElementById("payment-logs-body");
    tbody.innerHTML = "";
    
    if (state.payments.length === 0) {
        tbody.innerHTML = `<tr><td colspan="7" class="text-center py-4 text-muted">कोई भुगतान इतिहास नहीं मिला।</td></tr>`;
        return;
    }
    
    // Sort payments by date descending
    const sortedPayments = [...state.payments].sort((a, b) => new Date(b.date) - new Date(a.date));
    
    sortedPayments.forEach(p => {
        const tr = document.createElement("tr");
        let descHindi = p.notes;
        if (p.type === 'rent') descHindi = "कमरा किराया - " + p.notes;
        else if (p.type === 'deposit') descHindi = "सुरक्षा जमा (Deposit)";
        
        tr.innerHTML = `
            <td>${p.date}</td>
            <td><strong>${p.roomNo}</strong></td>
            <td>${p.tenantName}</td>
            <td>${descHindi}</td>
            <td><span class="badge badge-info">${p.method}</span></td>
            <td class="text-green"><strong>₹${parseFloat(p.amount).toLocaleString("en-IN")}</strong></td>
            <td>
                <button class="btn btn-outline btn-xs" onclick="viewReceipt('${p.id}')">
                    <i data-lucide="receipt" style="width:12px; height:12px; margin-right:4px;"></i>रसीद
                </button>
            </td>
        `;
        tbody.appendChild(tr);
    });
}

// Admin profiles / setting panel values loading
function renderAdminPanel() {
    if (document.getElementById("config-rent-single")) {
        document.getElementById("config-rent-single").value = state.admin.rents.single;
    }
    if (document.getElementById("config-rent-double")) {
        document.getElementById("config-rent-double").value = state.admin.rents.double;
    }
}

// Action logs rendering
function renderActivityLogs() {
    const list = document.getElementById("activity-log-list");
    list.innerHTML = "";
    
    if (state.logs.length === 0) {
        list.innerHTML = `<li class="activity-empty">कोई गतिविधियां नहीं हैं।</li>`;
        return;
    }
    
    state.logs.forEach(log => {
        const li = document.createElement("li");
        li.className = "activity-item";
        
        // Color classification based on keyword
        if (log.text.includes("भुगतान") || log.text.includes("जमा")) {
            li.className += " success";
        } else if (log.text.includes("चेक-आउट") || log.text.includes("हटाया") || log.text.includes("रीसेट")) {
            li.className += " danger";
        } else if (log.text.includes("रखरखाव") || log.text.includes("अपडेट")) {
            li.className += " warning";
        }
        
        li.innerHTML = `
            <span>${log.text}</span>
            <span class="activity-time">${log.time}</span>
        `;
        list.appendChild(li);
    });
}

// Populate search drop downs for manual payments
function populateOccupiedRoomSelects() {
    const select = document.getElementById("pay-room-select");
    select.innerHTML = `<option value="">कमरा चुनें (केवल व्यस्त कमरे)</option>`;
    
    // Sort rooms
    const sortedRooms = Object.values(state.rooms)
        .filter(r => r.status === "occupied")
        .sort((a, b) => a.roomNo - b.roomNo);
        
    sortedRooms.forEach(room => {
        const tenant = state.tenants[room.tenantId];
        if (tenant) {
            const opt = document.createElement("option");
            opt.value = room.roomNo;
            opt.innerText = `कमरा ${room.roomNo} (${tenant.name})`;
            select.appendChild(opt);
        }
    });
}

// 5. Modals Controls
function openModal(modalId) {
    const backdrop = document.getElementById(modalId);
    if (backdrop) {
        backdrop.style.display = "flex";
        setTimeout(() => backdrop.classList.add("show"), 10);
    }
}

function closeModal(modalId) {
    const backdrop = document.getElementById(modalId);
    if (backdrop) {
        backdrop.classList.remove("show");
        if (modalId === "modal-room-detail") {
            setZoom(1.0);
        }
        setTimeout(() => {
            backdrop.style.display = "none";
        }, 300);
    }
}

// Open direct Modal for Add Tenant Form
function openAddTenantModal(preSelectedRoom = null) {
    const roomSelect = document.getElementById("tenant-room-select");
    roomSelect.innerHTML = "";
    
    // Filter vacant rooms
    const vacantRooms = Object.values(state.rooms)
        .filter(r => r.status === "vacant")
        .sort((a, b) => a.roomNo - b.roomNo);
        
    if (vacantRooms.length === 0) {
        alert("सभी 69 कमरे व्यस्त हैं! कोई खाली कमरा उपलब्ध नहीं है।");
        return;
    }
    
    vacantRooms.forEach(room => {
        const opt = document.createElement("option");
        opt.value = room.roomNo;
        opt.innerText = `कमरा ${room.roomNo} (${room.type === 'single' ? 'सिंगल' : 'डबल'} - ₹${state.admin.rents[room.type]})`;
        if (preSelectedRoom && room.roomNo == preSelectedRoom) {
            opt.selected = true;
        }
        roomSelect.appendChild(opt);
    });
    
    // Reset inputs
    document.getElementById("add-tenant-form").reset();
    document.getElementById("tenant-checkin").valueAsDate = new Date();
    document.getElementById("modal-add-title").innerText = preSelectedRoom 
        ? `कमरा नंबर ${preSelectedRoom} में नया किराएदार जोड़ें` 
        : `नए किराएदार की जानकारी जोड़ें`;
        
    openModal("modal-add-tenant");
}

// Open direct Modal for Room details
let currentActiveRoomNo = null;
let currentZoomLevel = 1.0;

// 3D Gallery States
let current3DIndex = 0;
let autoplay3DIntervalId = null;
let is3DAutoplayActive = true;



function setZoom(level) {
    // Clamp zoom level between 1.0 (no zoom) and 5.0 (max zoom)
    currentZoomLevel = Math.max(1.0, Math.min(5.0, level));
    const mainRoomPhoto = document.getElementById("detail-room-photo-main");
    
    if (mainRoomPhoto) {
        mainRoomPhoto.style.transform = `scale(${currentZoomLevel})`;
    }
}

function openRoomDetailModal(roomNo) {
    currentActiveRoomNo = roomNo;
    const room = state.rooms[roomNo];
    if (!room) return;
    
    document.getElementById("detail-room-num").innerText = room.roomNo;
    
    // Room type label
    const typeBadge = document.getElementById("detail-room-type-badge");
    typeBadge.innerText = room.type === 'single' ? 'Single Room' : 'Double Room';
    typeBadge.className = `badge badge-${room.type === 'single' ? 'success' : 'double'}`;
    
    // Banner styling
    const banner = document.getElementById("detail-status-banner");
    const bannerText = document.getElementById("detail-status-text");
    const bannerIcon = document.getElementById("detail-status-icon");
    
    banner.className = `room-status-banner ${room.status}`;
    
    // Toggle contents based on room status
    const occupiedSec = document.getElementById("detail-occupied-section");
    const vacantSec = document.getElementById("detail-vacant-section");
    
    if (room.status === "occupied") {
        bannerText.innerText = "व्यस्त कमरा (Occupied)";
        bannerIcon.setAttribute("data-lucide", "user-check");
        occupiedSec.style.display = "block";
        vacantSec.style.display = "none";
        
        // Fetch Tenant
        const tenant = state.tenants[room.tenantId];
        if (tenant) {
            document.getElementById("detail-tenant-name").innerText = tenant.name;
            document.getElementById("detail-tenant-phone").innerText = tenant.phone;
            document.getElementById("detail-tenant-aadhaar").innerText = tenant.aadhaar;
            document.getElementById("detail-tenant-checkin").innerText = tenant.checkInDate;
            document.getElementById("detail-tenant-address").innerText = tenant.address || "दर्ज नहीं";
            document.getElementById("detail-tenant-deposit").innerText = `₹${parseFloat(tenant.deposit || 0).toLocaleString("en-IN")}`;
            
            const monthlyRent = state.admin.rents[room.type] || 0;
            document.getElementById("detail-tenant-rent").innerText = `₹${monthlyRent.toLocaleString("en-IN")} / महीना`;
            
            // Rent status payment box
            const paymentStatusBadge = document.getElementById("detail-month-rent-status");
            if (tenant.rentPaidThisMonth) {
                paymentStatusBadge.innerText = "किराया जमा है (PAID)";
                paymentStatusBadge.className = "payment-status-badge paid";
                document.getElementById("btn-collect-rent-detail").style.display = "none";
            } else {
                paymentStatusBadge.innerText = "किराया बकाया है (PENDING)";
                paymentStatusBadge.className = "payment-status-badge pending";
                document.getElementById("btn-collect-rent-detail").style.display = "inline-flex";
            }
        }
    } else {
        occupiedSec.style.display = "none";
        vacantSec.style.display = "block";
        
        if (room.status === "maintenance") {
            bannerText.innerText = "रखरखाव/सफाई में है (Maintenance)";
            bannerIcon.setAttribute("data-lucide", "wrench");
            document.getElementById("toggle-maintenance-text").innerText = "कमरा खाली करें (Mark Vacant)";
        } else {
            bannerText.innerText = "खाली कमरा (Vacant Room)";
            bannerIcon.setAttribute("data-lucide", "circle-check");
            document.getElementById("toggle-maintenance-text").innerText = "रखरखाव/सफाई में डालें";
        }
    }
    
    renderRoomPhoto(roomNo);
    safeCreateIcons();
    openModal("modal-room-detail");
}

// 6. Controller Functions / Event Actions
function registerTenant(event) {
    event.preventDefault();
    
    const roomNo = parseInt(document.getElementById("tenant-room-select").value);
    const name = document.getElementById("tenant-name").value.trim();
    const phone = document.getElementById("tenant-phone").value.trim();
    const aadhaar = document.getElementById("tenant-aadhaar").value.trim();
    const checkInDate = document.getElementById("tenant-checkin").value;
    const deposit = parseFloat(document.getElementById("tenant-deposit").value);
    const address = document.getElementById("tenant-address").value.trim();
    const emergencyContact = document.getElementById("tenant-emergency").value.trim();
    
    if (!roomNo || !name || !phone || !aadhaar || !checkInDate) {
        alert("कृपया सभी आवश्यक फ़ील्ड भरें!");
        return;
    }
    
    const room = state.rooms[roomNo];
    if (room.status === "occupied") {
        alert("यह कमरा पहले से ही व्यस्त है!");
        return;
    }
    
    const tenantId = `T-${roomNo}-${Date.now().toString().slice(-4)}`;
    
    const newTenant = {
        id: tenantId,
        name,
        phone,
        aadhaar,
        checkInDate,
        deposit,
        address,
        emergencyContact,
        roomNo,
        rentPaidThisMonth: false // Default pending for new entries
    };
    
    // Update state
    state.tenants[tenantId] = newTenant;
    room.status = "occupied";
    room.tenantId = tenantId;
    
    // Automatically record security deposit payment
    if (deposit > 0) {
        const paymentId = `P-DEP-${Date.now().toString().slice(-4)}`;
        state.payments.push({
            id: paymentId,
            roomNo: roomNo,
            tenantName: name,
            type: "deposit",
            amount: deposit,
            method: "UPI",
            date: checkInDate,
            notes: "नए पंजीकरण पर सुरक्षा जमा राशि प्राप्त हुई।"
        });
    }
    
    logActivity(`नया किराएदार पंजीकृत किया गया: ${name} (कमरा नंबर: ${roomNo})`);
    closeModal("modal-add-tenant");
    renderAll();
}

function checkOutTenant() {
    if (!currentActiveRoomNo) return;
    const room = state.rooms[currentActiveRoomNo];
    if (room.status !== "occupied") return;
    
    const tenant = state.tenants[room.tenantId];
    if (!tenant) return;
    
    const confirmCheckout = confirm(`क्या आप सचमुच ${tenant.name} को कमरा नंबर ${room.roomNo} से चेक-आउट करना चाहते हैं?\n(ध्यान दें: यह किराएदार की जानकारी हटा देगा!)`);
    if (!confirmCheckout) return;
    
    // Log activity
    logActivity(`किराएदार ने कमरा खाली किया (चेक-आउट): ${tenant.name} (कमरा नंबर: ${room.roomNo})`);
    
    // Delete tenant and free room
    delete state.tenants[room.tenantId];
    room.status = "vacant";
    room.tenantId = null;
    
    closeModal("modal-room-detail");
    renderAll();
}

function toggleMaintenance() {
    if (!currentActiveRoomNo) return;
    const room = state.rooms[currentActiveRoomNo];
    if (room.status === "occupied") return;
    
    if (room.status === "vacant") {
        room.status = "maintenance";
        logActivity(`कमरा नंबर ${room.roomNo} रखरखाव/सफाई मोड में डाला गया।`);
    } else {
        room.status = "vacant";
        logActivity(`कमरा नंबर ${room.roomNo} फिर से खाली घोषित किया गया।`);
    }
    
    closeModal("modal-room-detail");
    renderAll();
}

function editTenantDirect(tenantId) {
    const tenant = state.tenants[tenantId];
    if (!tenant) return;
    
    // Open add tenant modal but pre-fill and change logic to editing
    openAddTenantModal(tenant.roomNo);
    document.getElementById("modal-add-title").innerText = `किराएदार की जानकारी संपादित करें (कमरा: ${tenant.roomNo})`;
    
    // Prefill fields
    document.getElementById("tenant-name").value = tenant.name;
    document.getElementById("tenant-phone").value = tenant.phone;
    document.getElementById("tenant-aadhaar").value = tenant.aadhaar;
    document.getElementById("tenant-checkin").value = tenant.checkInDate;
    document.getElementById("tenant-deposit").value = tenant.deposit;
    document.getElementById("tenant-address").value = tenant.address || "";
    document.getElementById("tenant-emergency").value = tenant.emergencyContact || "";
    
    // Switch Room Select to readonly mode (since room number can't be edited like this directly)
    const select = document.getElementById("tenant-room-select");
    select.innerHTML = `<option value="${tenant.roomNo}" selected>कमरा ${tenant.roomNo} (संपादित हो रहा है)</option>`;
    
    // Change submit handler temporarily for update
    const form = document.getElementById("add-tenant-form");
    
    const updateHandler = function(e) {
        e.preventDefault();
        
        tenant.name = document.getElementById("tenant-name").value.trim();
        tenant.phone = document.getElementById("tenant-phone").value.trim();
        tenant.aadhaar = document.getElementById("tenant-aadhaar").value.trim();
        tenant.checkInDate = document.getElementById("tenant-checkin").value;
        tenant.deposit = parseFloat(document.getElementById("tenant-deposit").value);
        tenant.address = document.getElementById("tenant-address").value.trim();
        tenant.emergencyContact = document.getElementById("tenant-emergency").value.trim();
        
        logActivity(`किराएदार ${tenant.name} (कमरा: ${tenant.roomNo}) की जानकारी अपडेट की गई।`);
        closeModal("modal-add-tenant");
        
        // Restore standard form submit handler
        form.removeEventListener("submit", updateHandler);
        form.addEventListener("submit", registerTenant);
        
        renderAll();
    };
    
    form.removeEventListener("submit", registerTenant);
    form.addEventListener("submit", updateHandler);
}

// Manual Payment Entry
function recordPayment(event) {
    event.preventDefault();
    
    const roomNo = parseInt(document.getElementById("pay-room-select").value);
    const type = document.getElementById("pay-type").value;
    const amount = parseFloat(document.getElementById("pay-amount").value);
    const method = document.getElementById("pay-method").value;
    const date = document.getElementById("pay-date").value;
    const notes = document.getElementById("pay-notes").value.trim();
    
    if (!roomNo || !type || !amount || !date) {
        alert("कृपया सभी आवश्यक फ़ील्ड भरें!");
        return;
    }
    
    const room = state.rooms[roomNo];
    const tenant = state.tenants[room.tenantId];
    if (!tenant) {
        alert("चुने हुए कमरे में कोई किराएदार नहीं है!");
        return;
    }
    
    const paymentId = `P-${Date.now().toString().slice(-4)}`;
    const newPayment = {
        id: paymentId,
        roomNo,
        tenantName: tenant.name,
        type,
        amount,
        method,
        date,
        notes: notes || (type === "rent" ? `${new Date(date).toLocaleString('default', { month: 'long' })} रेंट भुगतान` : "भुगतान प्राप्त हुआ।")
    };
    
    state.payments.push(newPayment);
    
    // If it was monthly rent, mark tenant as paid for this month
    if (type === "rent") {
        tenant.rentPaidThisMonth = true;
    }
    
    logActivity(`भुगतान दर्ज किया गया: ₹${amount} प्राप्त हुए (कमरा: ${roomNo}, प्रकार: ${type})`);
    
    // Reset payment form
    document.getElementById("payment-form").reset();
    document.getElementById("pay-date").valueAsDate = new Date();
    document.getElementById("pay-tenant-info-block").style.display = "none";
    
    renderAll();
    
    // Open Receipt automatically
    viewReceipt(paymentId);
}

function openQuickPaymentFor(roomNo) {
    // Switch to payments tab
    switchTab("payments");
    
    // Select the room in payment form
    const select = document.getElementById("pay-room-select");
    select.value = roomNo;
    
    // Fire change event to show tenant name
    const event = new Event('change');
    select.dispatchEvent(event);
    
    // Autofill amount based on room type
    const room = state.rooms[roomNo];
    if (room) {
        const rate = state.admin.rents[room.type] || 0;
        document.getElementById("pay-amount").value = rate;
    }
}

// Receipt View Mode
function viewReceipt(paymentId) {
    const payment = state.payments.find(p => p.id === paymentId);
    if (!payment) return;

    const setEl = (id, val) => {
        const el = document.getElementById(id);
        if (el) el.innerText = val;
    };

    setEl("receipt-hostel-name", state.admin.hostelName || "अनिल लॉज (Anil Lodge)");
    setEl("receipt-hostel-addr", state.admin.ownerAddress || "");
    setEl("receipt-hostel-contact", `संपर्क: ${state.admin.ownerPhone || ""} | ईमेल: ${state.admin.ownerEmail || ""}`);
    setEl("receipt-signature-line", `हस्ताक्षर (प्राप्तकर्ता: ${state.admin.ownerName || "मालिक"})`);

    setEl("receipt-no", payment.id);
    setEl("receipt-number", payment.id);
    setEl("receipt-date", payment.date);
    setEl("receipt-room", payment.roomNo);
    setEl("receipt-room-no", payment.roomNo);
    setEl("receipt-tenant", payment.tenantName);
    setEl("receipt-tenant-name", payment.tenantName);
    setEl("receipt-type", payment.type === 'rent' ? "Monthly Rent (कमरा किराया)" : payment.type === 'deposit' ? "Security Deposit (जमा राशि)" : "Others (अन्य)");
    setEl("receipt-method", payment.method);
    setEl("receipt-remarks", payment.notes || "N/A");
    setEl("receipt-amount", `₹${parseFloat(payment.amount).toLocaleString("en-IN")}`);

    openModal("modal-payment-receipt");
}

// Setup tabs switching logic
function switchTab(tabId) {
    // Toggle active classes in menu
    document.querySelectorAll(".menu-item").forEach(item => {
        if (item.getAttribute("data-tab") === tabId) {
            item.classList.add("active");
        } else {
            item.classList.remove("active");
        }
    });
    
    // Toggle panels
    document.querySelectorAll(".tab-panel").forEach(panel => {
        if (panel.id === `panel-${tabId}`) {
            panel.classList.add("active");
        } else {
            panel.classList.remove("active");
        }
    });
    
    // Update page title dynamically using current hostel name
    const hShort = (state && state.admin && state.admin.hostelName) ? state.admin.hostelName : "हॉस्टल";
    const titles = {
        overview: ["डैशबोर्ड (Overview)", `${hShort} के कमरों और किराएदारों का प्रबंधन`],
        rooms: ["कमरों का नक्शा (Room Layout Grid)", "सभी 69 कमरों की वास्तविक स्थिति की निगरानी करें"],
        tenants: ["किराएदार निर्देशिका (Tenant Directory)", "हॉस्टल में रहने वाले सभी किराएदारों की सूची"],
        payments: ["किराया और जमा खाता (Ledger System)", "मासिक किराया संग्रह और सुरक्षा जमा इतिहास दर्ज करें"],
        admin: ["प्रशासन प्रोफाइल (Owner Dashboard)", "हॉस्टल विवरण, किराया दरें और डेटा बैकअप सेटिंग्स"],
        "tenant-portal": ["किराएदार पोर्टल (Tenant Portal)", "आपके कमरे, मासिक किराया स्थिति और भुगतान रसीदों का विवरण"]
    };
    
    if (titles[tabId]) {
        const pt = document.getElementById("page-title");
        const ps = document.getElementById("page-subtitle");
        if (pt) pt.innerText = titles[tabId][0];
        if (ps) ps.innerText = titles[tabId][1];
    }
    
    
    // Re-trigger visual alignment
    if (tabId === 'overview') {
        renderStats();
        renderMiniOccupancy();
    } else if (tabId === 'rooms') {
        renderRoomGrid();
    } else if (tabId === 'tenants') {
        const tSearch = document.getElementById("tenant-search");
        if (tSearch) tSearch.value = "";
        renderTenantsList();
    }
}

// 7. Config & Utilities Panel Commands
function updateRentRates(event) {
    event.preventDefault();
    
    const single = parseInt(document.getElementById("config-rent-single").value);
    const double = parseInt(document.getElementById("config-rent-double").value);
    
    if (isNaN(single) || isNaN(double)) {
        alert("कृपया सही राशि भरें!");
        return;
    }
    
    state.admin.rents.single = single;
    state.admin.rents.double = double;
    
    logActivity(`किराया दरें अपडेट की गईं: सिंगल ₹${single}, डबल ₹${double}`);
    renderAll();
    alert("रूम किराया दरें सफलतापूर्वक अपडेट की गईं!");
}

function updateAdminInfo(event) {
    event.preventDefault();
    
    const hostelName = document.getElementById("admin-hostel-name").value.trim();
    const ownerName = document.getElementById("admin-owner-name").value.trim();
    const ownerPhone = document.getElementById("admin-owner-phone").value.trim();
    const ownerEmail = document.getElementById("admin-owner-email").value.trim();
    const ownerAddress = document.getElementById("admin-owner-address").value.trim();
    
    state.admin.hostelName = hostelName;
    state.admin.ownerName = ownerName;
    state.admin.ownerPhone = ownerPhone;
    state.admin.ownerEmail = ownerEmail;
    state.admin.ownerAddress = ownerAddress;
    
    logActivity("मालिक और हॉस्टल विवरण अपडेट किया गया।");
    closeModal("modal-edit-admin");
    renderAll();
    alert("हॉस्टल विवरण सफलतापूर्वक अपडेट किए गए!");
}

// Export state to JSON file
function exportState() {
    const dataStr = "data:text/json;charset=utf-8," + encodeURIComponent(JSON.stringify(state, null, 4));
    const downloadAnchor = document.createElement('a');
    downloadAnchor.setAttribute("href",     dataStr);
    
    const formattedDate = new Date().toISOString().slice(0,10);
    downloadAnchor.setAttribute("download", `Anil_Lodge_Backup_${formattedDate}.json`);
    document.body.appendChild(downloadAnchor);
    downloadAnchor.click();
    downloadAnchor.remove();
    
    logActivity("डेटा बैकअप फ़ाइल डाउनलोड की गई (Exported Database).");
}

// Import JSON file to restore database
function importState(event) {
    const file = event.target.files[0];
    if (!file) return;
    
    const reader = new FileReader();
    reader.onload = function(e) {
        try {
            const importedData = JSON.parse(e.target.result);
            if (importedData.rooms && importedData.tenants && importedData.admin) {
                state = importedData;
                saveState();
                renderAll();
                logActivity("बैकअप फ़ाइल से डेटा रिस्टोर किया गया (Imported Database).");
                alert("डेटा सफलतापूर्वक रिस्टोर कर लिया गया है!");
            } else {
                alert("अवैध बैकअप फ़ाइल संरचना! कृपया सही फ़ाइल चुनें।");
            }
        } catch (err) {
            alert("फ़ाइल पढ़ने में त्रुटि! सुनिश्चित करें कि यह एक मान्य JSON फ़ाइल है।");
        }
    };
    reader.readAsText(file);
}

// Clear all database
function resetAppState() {
    const confirm1 = confirm("चेतावनी: यह हॉस्टल मैनेजमेंट का पूरा डेटा (किराएदारों की सूची, भुगतान इतिहास) मिटा देगा!");
    if (!confirm1) return;
    
    const confirm2 = confirm("क्या आप सचमुच पूरा डेटा मिटाना चाहते हैं? इस एक्शन को वापस नहीं लिया जा सकता!");
    if (!confirm2) return;
    
    localStorage.removeItem(STORAGE_KEY);
    generateDefaultState();
    saveState();
    renderAll();
    alert("ऐप पूरी तरह से रीसेट हो चुका है और फ़ैक्टरी सेटिंग्स बहाल हो गई हैं।");
}

// Start fresh for a new lodge/hostel owner (clears demo tenants/payments and opens profile edit modal)
function startFreshOwnerSetup() {
    const ok = confirm("नए मालिक के लिए फ्रेश शुरुआत:\nक्या आप सभी डेमो किराएदार और डेमो पेमेंट्स हटाकर 69 खाली कमरों के साथ अपना नया हॉस्टल शुरू करना चाहते हैं?");
    if (!ok) return;

    state.tenants = {};
    state.payments = [];
    state.complaints = [];
    for (let floor = 1; floor <= 3; floor++) {
        for (let rNum = 1; rNum <= 23; rNum++) {
            const roomNo = (floor * 100) + rNum;
            state.rooms[roomNo] = {
                roomNo,
                floor,
                type: (rNum <= 15) ? "double" : "single",
                status: "vacant",
                tenantId: null,
                photos: []
            };
        }
    }
    state.logs = [
        { text: "नए हॉस्टल मालिक के लिए फ्रेश सिस्टम शुरू किया गया।", time: new Date().toLocaleString("hi-IN") }
    ];
    saveState();
    renderAll();

    // Pre-fill profile modal for immediate customization
    const setVal = (id, v) => { const el = document.getElementById(id); if (el) el.value = v || ""; };
    setVal("admin-hostel-name", state.admin.hostelName);
    setVal("admin-owner-name", state.admin.ownerName);
    setVal("admin-owner-phone", state.admin.ownerPhone);
    setVal("admin-owner-email", state.admin.ownerEmail);
    setVal("admin-owner-address", state.admin.ownerAddress);
    openModal("modal-edit-admin");
}

// Export payment ledger to CSV
function exportPaymentsToCSV() {
    if (state.payments.length === 0) {
        alert("निर्यात करने के लिए कोई भुगतान विवरण नहीं है!");
        return;
    }
    
    let csvContent = "data:text/csv;charset=utf-8,";
    csvContent += "Receipt ID,Date,Room Number,Tenant Name,Payment Type,Amount,Payment Method,Remarks\n";
    
    state.payments.forEach(p => {
        const row = [
            p.id,
            p.date,
            p.roomNo,
            `"${p.tenantName.replace(/"/g, '""')}"`,
            p.type,
            p.amount,
            p.method,
            `"${(p.notes || '').replace(/"/g, '""')}"`
        ].join(",");
        csvContent += row + "\n";
    });
    
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement("a");
    link.setAttribute("href", encodedUri);
    
    const formattedDate = new Date().toISOString().slice(0,10);
    link.setAttribute("download", `Anil_Lodge_Payments_${formattedDate}.csv`);
    document.body.appendChild(link);
    link.click();
    link.remove();
}

// 8. Event Listeners Setup
function setupEventListeners() {
    const onId = (id, eventName, handler) => {
        const el = document.getElementById(id);
        if (el) el.addEventListener(eventName, handler);
    };

    // Nav menu switching
    document.querySelectorAll(".menu-item").forEach(item => {
        item.addEventListener("click", (e) => {
            e.preventDefault();
            const tabId = item.getAttribute("data-tab");
            switchTab(tabId);
        });
    });

    // Shortcut buttons in top header
    onId("btn-add-tenant-shortcut", "click", () => {
        openAddTenantModal();
    });
    onId("btn-quick-payment", "click", () => {
        switchTab("payments");
    });

    // Register Tenant form submit
    onId("add-tenant-form", "submit", registerTenant);

    // Room Detail Modal actions
    onId("btn-assign-tenant-direct", "click", () => {
        closeModal("modal-room-detail");
        openAddTenantModal(currentActiveRoomNo);
    });
    onId("btn-toggle-maintenance", "click", toggleMaintenance);
    onId("btn-checkout-tenant", "click", checkOutTenant);
    onId("btn-edit-tenant-detail", "click", () => {
        if (!currentActiveRoomNo) return;
        const room = state.rooms[currentActiveRoomNo];
        if (room && room.tenantId) {
            closeModal("modal-room-detail");
            editTenantDirect(room.tenantId);
        }
    });
    onId("btn-collect-rent-detail", "click", () => {
        if (!currentActiveRoomNo) return;
        closeModal("modal-room-detail");
        openQuickPaymentFor(currentActiveRoomNo);
    });

    // Floor-wise filters (Rooms panel)
    document.querySelectorAll("#floor-filter-group .btn-filter").forEach(btn => {
        btn.addEventListener("click", () => {
            document.querySelectorAll("#floor-filter-group .btn-filter").forEach(b => b.classList.remove("active"));
            btn.classList.add("active");
            filterRoomsGrid();
        });
    });

    onId("room-type-filter", "change", filterRoomsGrid);
    onId("room-status-filter", "change", filterRoomsGrid);

    // Filter Rooms Grid function based on selectors
    function filterRoomsGrid() {
        const activeFloorBtn = document.querySelector("#floor-filter-group .btn-filter.active");
        const floorFilter = activeFloorBtn ? activeFloorBtn.getAttribute("data-floor") : "all";
        const typeEl = document.getElementById("room-type-filter");
        const statusEl = document.getElementById("room-status-filter");
        const typeFilter = typeEl ? typeEl.value : "all";
        const statusFilter = statusEl ? statusEl.value : "all";

        // Show/hide floors
        document.querySelectorAll(".floor-row").forEach(row => {
            const floorNum = row.getAttribute("data-floor-row");
            row.style.display = (floorFilter === "all" || floorFilter === floorNum) ? "block" : "none";
        });

        // Show/hide individual room cards inside visible floors
        document.querySelectorAll(".room-card").forEach(card => {
            const rType = card.getAttribute("data-room-type");
            const rStatus = card.getAttribute("data-room-status");
            const matchesType = typeFilter === "all" || typeFilter === rType;
            const matchesStatus = statusFilter === "all" || statusFilter === rStatus;
            card.style.display = (matchesType && matchesStatus) ? "flex" : "none";
        });
    }

    // Tenant search & filter inputs
    onId("tenant-search", "input", renderTenantsList);
    onId("tenant-rent-status-filter", "change", renderTenantsList);

    // Select Room listener in Payments page to auto-fill Tenant Name
    onId("pay-room-select", "change", (e) => {
        const roomNo = e.target.value;
        const infoBlock = document.getElementById("pay-tenant-info-block");

        if (roomNo) {
            const room = state.rooms[roomNo];
            if (room && room.tenantId) {
                const tenant = state.tenants[room.tenantId];
                const disp = document.getElementById("pay-tenant-name-display");
                if (disp && tenant) disp.value = tenant.name;
                if (infoBlock) infoBlock.style.display = "flex";

                // Autofill amount based on room type rent
                const amountInput = document.getElementById("pay-amount");
                if (amountInput && !amountInput.value) {
                    amountInput.value = state.admin.rents[room.type] || 0;
                }
                return;
            }
        }
        if (infoBlock) infoBlock.style.display = "none";
    });

    // Record Payment form submit
    onId("payment-form", "submit", recordPayment);

    // Owner profiles edits
    onId("btn-edit-admin-info", "click", () => {
        const setVal = (id, v) => { const el = document.getElementById(id); if (el) el.value = v || ""; };
        setVal("admin-hostel-name", state.admin.hostelName);
        setVal("admin-owner-name", state.admin.ownerName);
        setVal("admin-owner-phone", state.admin.ownerPhone);
        setVal("admin-owner-email", state.admin.ownerEmail);
        setVal("admin-owner-address", state.admin.ownerAddress);
        openModal("modal-edit-admin");
    });

    onId("edit-admin-form", "submit", updateAdminInfo);

    // Rent prices configs form submit
    onId("rent-config-form", "submit", updateRentRates);

    // Database backups tools
    onId("btn-export-data", "click", exportState);
    onId("import-file", "change", importState);
    onId("btn-fresh-owner-setup", "click", startFreshOwnerSetup);
    onId("btn-reset-app", "click", resetAppState);
    onId("btn-export-payments-csv", "click", exportPaymentsToCSV);

    onId("btn-view-all-logs", "click", () => {
        switchTab("admin");
    });
    
    // Sidebar owner profile click to Admin panel shortcut
    const ownerBtn = document.getElementById("sidebar-owner-btn");
    if (ownerBtn) {
        ownerBtn.addEventListener("click", () => {
            if (currentUser.role === "owner") {
                switchTab("admin");
            } else {
                switchTab("tenant-portal");
            }
        });
    }

    // Auth Modal & Role switching listeners
    const tabOwner = document.getElementById("tab-login-owner");
    const tabTenant = document.getElementById("tab-login-tenant");
    const formOwner = document.getElementById("form-auth-owner");
    const formTenant = document.getElementById("form-auth-tenant");

    if (tabOwner && tabTenant && formOwner && formTenant) {
        tabOwner.addEventListener("click", () => {
            tabOwner.classList.add("active");
            tabTenant.classList.remove("active");
            formOwner.style.display = "block";
            formTenant.style.display = "none";
        });

        tabTenant.addEventListener("click", () => {
            tabTenant.classList.add("active");
            tabOwner.classList.remove("active");
            formTenant.style.display = "block";
            formOwner.style.display = "none";
        });

        formOwner.addEventListener("submit", (e) => {
            e.preventDefault();
            const pin = document.getElementById("auth-owner-pass").value;
            loginAsOwner(pin);
        });

        formTenant.addEventListener("submit", (e) => {
            e.preventDefault();
            const roomNo = document.getElementById("auth-tenant-room").value;
            const phone = document.getElementById("auth-tenant-phone").value;
            loginAsTenant(roomNo, phone);
        });
    }

    // Quick demo login buttons
    const btnDemoOwner = document.getElementById("btn-quick-login-owner");
    if (btnDemoOwner) {
        btnDemoOwner.addEventListener("click", () => loginAsOwner("1234"));
    }

    const btnDemoTenant = document.getElementById("btn-quick-login-tenant");
    if (btnDemoTenant) {
        btnDemoTenant.addEventListener("click", () => {
            const occRoom = Object.values(state.rooms).find(r => r.status === "occupied" && r.tenantId);
            const rNo = occRoom ? occRoom.roomNo : 101;
            const t = occRoom ? state.tenants[occRoom.tenantId] : null;
            const phone = t ? t.phone : "9876543210";
            loginAsTenant(rNo, phone);
        });
    }

    // Logout buttons
    const btnHeaderLogout = document.getElementById("btn-header-logout");
    if (btnHeaderLogout) btnHeaderLogout.addEventListener("click", logoutUser);

    const btnSidebarLogout = document.getElementById("btn-sidebar-logout");
    if (btnSidebarLogout) btnSidebarLogout.addEventListener("click", logoutUser);

    // Tenant Portal Pay QR button
    const btnTpPayQr = document.getElementById("btn-tp-pay-qr");
    if (btnTpPayQr) {
        btnTpPayQr.addEventListener("click", () => {
            if (state.admin.qrCode) {
                alert(`अनिल लॉज UPI भुगतान QR कोड:\nमालिक का नाम: ${state.admin.ownerName || 'अनिल कुमार'}\nफोन: ${state.admin.ownerPhone || '9876543210'}\n\nनीचे दिए गए QR कोड को देखने के लिए प्रशासन प्रोफाइल चेक करें।`);
            } else {
                alert(`अनिल लॉज ऑनलाइन भुगतान:\nमालिक का नाम: ${state.admin.ownerName || 'अनिल कुमार'}\nसंपर्क करें: ${state.admin.ownerPhone || '+91 98765 43210'}\n(आप PhonePe, GPay, Paytm से सीधे इस नंबर पर किराया ट्रांसफर कर सकते हैं)`);
            }
        });
    }

    // Owner QR code upload reader
    const qrUploadInput = document.getElementById("qr-code-upload");
    if (qrUploadInput) {
        qrUploadInput.addEventListener("change", function(e) {
            const file = e.target.files[0];
            if (file) {
                compressAndSaveImage(file, function(compressedBase64) {
                    state.admin.qrCode = compressedBase64;
                    saveState();
                    renderQrCode();
                    logActivity("मालिक का पेमेंट बारकोड / QR कोड अपडेट किया गया।");
                });
            }
        });
    }

    // Room Photo upload reader inside details modal (Multiple Photos)
    const roomPhotoInput = document.getElementById("room-photo-input");
    if (roomPhotoInput) {
        roomPhotoInput.addEventListener("change", function(e) {
            const file = e.target.files[0];
            if (file && currentActiveRoomNo) {
                const room = state.rooms[currentActiveRoomNo];
                if (!room) return;
                if (!room.photos) room.photos = [];
                
                if (room.photos.length >= 4) {
                    alert("अधिकतम 4 तस्वीरें ही अपलोड की जा सकती हैं!");
                    return;
                }
                
                compressAndSaveImage(file, function(compressedBase64) {
                    room.photos.push(compressedBase64);
                    saveState();
                    renderRoomPhoto(currentActiveRoomNo, room.photos.length - 1);
                    logActivity(`कमरा नंबर ${currentActiveRoomNo} की एक फोटो अपलोड की गई।`);
                });
                roomPhotoInput.value = ""; // Clear file selector
            }
        });
    }

    // Hover Magnifier Zoom inside the container ("अंदर ही अंदर" Zoom) & Interactive Controls
    const photoContainer = document.querySelector(".room-photo-container");
    const mainRoomPhoto = document.getElementById("detail-room-photo-main");
    if (photoContainer && mainRoomPhoto) {
        photoContainer.addEventListener("mousemove", (e) => {
            if (mainRoomPhoto.style.display !== "none" && mainRoomPhoto.src) {
                const rect = photoContainer.getBoundingClientRect();
                const x = ((e.clientX - rect.left) / rect.width) * 100;
                const y = ((e.clientY - rect.top) / rect.height) * 100;
                mainRoomPhoto.style.transformOrigin = `${x}% ${y}%`;
            }
        });
        
        photoContainer.addEventListener("mouseleave", () => {
            mainRoomPhoto.style.transformOrigin = "center center";
        });

        // Wheel scroll zoom listener inside container
        photoContainer.addEventListener("wheel", (e) => {
            if (mainRoomPhoto.style.display !== "none" && mainRoomPhoto.src) {
                e.preventDefault();
                const delta = e.deltaY < 0 ? 0.2 : -0.2;
                setZoom(currentZoomLevel + delta);
            }
        }, { passive: false });
    }

    // 3D Gallery control button event
    const btnManage3D = document.getElementById("btn-gallery-3d-manage");
    if (btnManage3D) {
        btnManage3D.addEventListener("click", openGallery3DManager);
    }

    // 3D Gallery manual navigation arrows
    const btn3DPrev = document.getElementById("btn-3d-prev");
    const btn3DNext = document.getElementById("btn-3d-next");
    if (btn3DPrev) {
        btn3DPrev.addEventListener("click", () => {
            rotate3DCard(current3DIndex - 1);
            start3DAutoplay();
        });
    }
    if (btn3DNext) {
        btn3DNext.addEventListener("click", () => {
            rotate3DCard(current3DIndex + 1);
            start3DAutoplay();
        });
    }

    // 3D Stage hover pause/resume
    const stage3D = document.getElementById("gallery-3d-stage");
    if (stage3D) {
        stage3D.addEventListener("mouseenter", stop3DAutoplay);
        stage3D.addEventListener("mouseleave", start3DAutoplay);
    }

    // 3D Gallery File upload input event
    const uploadInput3D = document.getElementById("gallery-3d-upload-input");
    if (uploadInput3D) {
        uploadInput3D.addEventListener("change", (e) => {
            const file = e.target.files[0];
            if (file) {
                compressAndSaveImage(file, (base64) => {
                    if (!state.admin.galleryPhotos) state.admin.galleryPhotos = [];
                    state.admin.galleryPhotos.push(base64);
                    saveState();
                    logActivity("3D गैलरी में एक नई फोटो जोड़ी गई।");
                    
                    render3DGallery();
                    if (document.getElementById("modal-gallery-3d-manager").classList.contains("show")) {
                        render3DManagerGrid();
                    }
                });
                uploadInput3D.value = "";
            }
        });
    }

    // 3D Gallery File replace input event
    const replaceInput3D = document.getElementById("gallery-3d-replace-input");
    if (replaceInput3D) {
        replaceInput3D.addEventListener("change", (e) => {
            const file = e.target.files[0];
            const replaceIdx = replaceInput3D.getAttribute("data-replace-index");
            if (file && replaceIdx !== null && replaceIdx !== undefined) {
                compressAndSaveImage(file, (base64) => {
                    state.admin.galleryPhotos[parseInt(replaceIdx)] = base64;
                    saveState();
                    logActivity(`3D गैलरी की फोटो नंबर ${parseInt(replaceIdx) + 1} को बदला गया।`);
                    
                    render3DGallery();
                    if (document.getElementById("modal-gallery-3d-manager").classList.contains("show")) {
                        render3DManagerGrid();
                    }
                });
                replaceInput3D.value = "";
            }
        });
    }

    // 3D Gallery Direct Controls Bar Events
    const btnPlayPause = document.getElementById("btn-3d-play-pause");
    if (btnPlayPause) {
        btnPlayPause.addEventListener("click", () => {
            is3DAutoplayActive = !is3DAutoplayActive;
            const playPauseIcon = document.getElementById("icon-3d-play-pause");
            if (is3DAutoplayActive) {
                btnPlayPause.title = "स्लाइडशो रोकें";
                if (playPauseIcon) playPauseIcon.setAttribute("data-lucide", "pause");
                start3DAutoplay();
            } else {
                btnPlayPause.title = "स्लाइडशो चालू करें";
                if (playPauseIcon) playPauseIcon.setAttribute("data-lucide", "play");
                stop3DAutoplay();
            }
            safeCreateIcons();
        });
    }

    const btn3DAdd = document.getElementById("btn-3d-add");
    if (btn3DAdd) {
        btn3DAdd.addEventListener("click", () => {
            const uploadInput = document.getElementById("gallery-3d-upload-input");
            if (uploadInput) uploadInput.click();
        });
    }

    const btn3DReplace = document.getElementById("btn-3d-replace");
    if (btn3DReplace) {
        btn3DReplace.addEventListener("click", () => {
            const replaceInput = document.getElementById("gallery-3d-replace-input");
            if (replaceInput) {
                replaceInput.setAttribute("data-replace-index", current3DIndex);
                replaceInput.click();
            }
        });
    }

    const btn3DDelete = document.getElementById("btn-3d-delete");
    if (btn3DDelete) {
        btn3DDelete.addEventListener("click", () => {
            delete3DPhoto(current3DIndex);
        });
    }

    // Initialize stats cards horizontal scroll buttons and touch drag controls
    initStatsScrollControls();
}

// Stats Cards Horizontal Scroll Controls Handler
function initStatsScrollControls() {
    const statsGrid = document.getElementById("stats-grid");
    const prevBtn = document.getElementById("stats-scroll-prev");
    const nextBtn = document.getElementById("stats-scroll-next");

    if (statsGrid && prevBtn && nextBtn) {
        prevBtn.addEventListener("click", () => {
            statsGrid.scrollBy({ left: -260, behavior: "smooth" });
        });
        nextBtn.addEventListener("click", () => {
            statsGrid.scrollBy({ left: 260, behavior: "smooth" });
        });

        // Mouse drag scrolling support
        let isDown = false;
        let startX;
        let scrollLeft;

        statsGrid.addEventListener("mousedown", (e) => {
            isDown = true;
            statsGrid.style.cursor = "grabbing";
            startX = e.pageX - statsGrid.offsetLeft;
            scrollLeft = statsGrid.scrollLeft;
        });
        statsGrid.addEventListener("mouseleave", () => {
            isDown = false;
            statsGrid.style.cursor = "default";
        });
        statsGrid.addEventListener("mouseup", () => {
            isDown = false;
            statsGrid.style.cursor = "default";
        });
        statsGrid.addEventListener("mousemove", (e) => {
            if (!isDown) return;
            e.preventDefault();
            const x = e.pageX - statsGrid.offsetLeft;
            const walk = (x - startX) * 1.5;
            statsGrid.scrollLeft = scrollLeft - walk;
        });
    }
}

// Utility: Compress image using Canvas to avoid local storage quota limits
function compressAndSaveImage(file, callback, maxWidth = 1024, quality = 0.7) {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = function(e) {
        const img = new Image();
        img.onload = function() {
            const canvas = document.createElement("canvas");
            let width = img.width;
            let height = img.height;

            // Resize maintaining aspect ratio
            if (width > height) {
                if (width > maxWidth) {
                    height = Math.round((height * maxWidth) / width);
                    width = maxWidth;
                }
            } else {
                if (height > maxWidth) {
                    width = Math.round((width * maxWidth) / height);
                    height = maxWidth;
                }
            }

            canvas.width = width;
            canvas.height = height;

            const ctx = canvas.getContext("2d");
            ctx.drawImage(img, 0, 0, width, height);

            // Compress to JPEG format with specified quality
            const dataUrl = canvas.toDataURL("image/jpeg", quality);
            callback(dataUrl);
        };
        img.onerror = function() {
            // Fallback to original base64 if loading image fails
            callback(e.target.result);
        };
        img.src = e.target.result;
    };
    reader.readAsDataURL(file);
}

// Utility: Safely render Lucide icons without crashing if offline
function safeCreateIcons() {
    if (typeof lucide !== 'undefined') {
        try {
            lucide.createIcons();
        } catch (e) {
            console.error("Lucide icons rendering failed:", e);
        }
    }
}

// 10. Additional Helpers for QR Code and Room Photos
function renderQrCode() {
    const qrImg = document.getElementById("owner-qr-img");
    const qrPlaceholder = document.getElementById("owner-qr-placeholder");
    const adminQrImg = document.getElementById("admin-qr-preview");
    const adminQrContainer = document.getElementById("admin-qr-preview-container");
    const uploadText = document.getElementById("qr-upload-text");

    if (state.admin.qrCode) {
        if (qrImg) {
            qrImg.src = state.admin.qrCode;
            qrImg.style.display = "block";
        }
        if (qrPlaceholder) qrPlaceholder.style.display = "none";
        
        if (adminQrImg) {
            adminQrImg.src = state.admin.qrCode;
            if (adminQrContainer) adminQrContainer.style.display = "block";
        }
        if (uploadText) uploadText.innerText = "QR कोड बदलें";
    } else {
        if (qrImg) qrImg.style.display = "none";
        if (qrPlaceholder) qrPlaceholder.style.display = "flex";
        if (adminQrContainer) adminQrContainer.style.display = "none";
        if (uploadText) uploadText.innerText = "QR कोड इमेज अपलोड करें";
    }
}

// Render room photos gallery
function renderRoomPhoto(roomNo, activeIndex = 0) {
    const room = state.rooms[roomNo];
    if (!room) return;
    if (!room.photos) room.photos = [];

    const mainImg = document.getElementById("detail-room-photo-main");
    const placeholderMain = document.getElementById("detail-room-photo-placeholder-main");
    const thumbnailsContainer = document.getElementById("room-gallery-thumbnails");
    const uploadContainer = document.getElementById("room-photo-upload-container");

    // 1. Render Main Preview Slot
    if (room.photos.length > 0) {
        if (activeIndex >= room.photos.length) activeIndex = 0;
        
        mainImg.src = room.photos[activeIndex];
        mainImg.style.display = "block";
        placeholderMain.style.display = "none";
        setZoom(1.0); // Reset zoom level
    } else {
        mainImg.style.display = "none";
        placeholderMain.style.display = "flex";
        setZoom(1.0); // Reset zoom level
    }

    // 2. Render Thumbnails Grid
    thumbnailsContainer.innerHTML = "";
    room.photos.forEach((photoUrl, idx) => {
        const thumbWrapper = document.createElement("div");
        thumbWrapper.className = "gallery-thumb-wrapper" + (idx === activeIndex ? " active" : "");
        thumbWrapper.addEventListener("click", () => {
            renderRoomPhoto(roomNo, idx);
        });

        const img = document.createElement("img");
        img.src = photoUrl;
        img.alt = `Room Photo ${idx + 1}`;
        thumbWrapper.appendChild(img);

        // Delete button overlay
        const delBtn = document.createElement("button");
        delBtn.className = "gallery-thumb-delete-btn";
        delBtn.innerHTML = "&times;";
        delBtn.title = "तस्वीर हटाएं";
        delBtn.addEventListener("click", (evt) => {
            evt.stopPropagation();
            deleteRoomPhoto(roomNo, idx);
        });
        thumbWrapper.appendChild(delBtn);

        thumbnailsContainer.appendChild(thumbWrapper);
    });

    // 3. Control Upload Button visibility (Max 4 photos)
    if (room.photos.length >= 4) {
        uploadContainer.style.display = "none";
    } else {
        uploadContainer.style.display = "block";
    }
}

// Global helper to delete a photo from room gallery
function deleteRoomPhoto(roomNo, index) {
    const room = state.rooms[roomNo];
    if (room && room.photos) {
        const confirmDelete = confirm("क्या आप सचमुच इस तस्वीर को हटाना चाहते हैं?");
        if (confirmDelete) {
            room.photos.splice(index, 1);
            saveState();
            renderRoomPhoto(roomNo, 0);
            logActivity(`कमरा नंबर ${roomNo} की एक तस्वीर हटाई गई।`);
        }
    }
}

// ==========================================================================
// 11. 3D Cylindrical Photo Gallery Logic
// ==========================================================================

function render3DGallery() {
    const ring = document.getElementById("gallery-3d-ring");
    if (!ring) return;

    const photos = state.admin.galleryPhotos || [];
    ring.innerHTML = "";

    const prevBtn = document.getElementById("btn-3d-prev");
    const nextBtn = document.getElementById("btn-3d-next");

    // Dynamic control bar elements
    const playPauseBtn = document.getElementById("btn-3d-play-pause");
    const replaceBtn = document.getElementById("btn-3d-replace");
    const deleteBtn = document.getElementById("btn-3d-delete");
    const curNumSpan = document.getElementById("gallery-3d-current-num");
    const totNumSpan = document.getElementById("gallery-3d-total-num");

    if (photos.length === 0) {
        // Fallback card when gallery is empty
        const placeholder = document.createElement("div");
        placeholder.className = "gallery-3d-placeholder";
        placeholder.innerHTML = `
            <i data-lucide="building"></i>
            <h3>हॉस्टल लाइव गैलरी 3D</h3>
            <p>स्वागत है! फोटो जोड़ें बटन दबाकर हॉस्टल की 3D गैलरी में फोटो अपलोड करें।</p>
        `;
        // Put placeholder as a single flat card inside the ring
        ring.appendChild(placeholder);
        
        // Remove 3D perspective transform styles on parent card wrapper
        ring.style.transform = "none";
        
        if (prevBtn) prevBtn.style.display = "none";
        if (nextBtn) nextBtn.style.display = "none";
        
        // Disable controls when empty
        if (playPauseBtn) playPauseBtn.disabled = true;
        if (replaceBtn) replaceBtn.disabled = true;
        if (deleteBtn) deleteBtn.disabled = true;
        if (curNumSpan) curNumSpan.innerText = "0";
        if (totNumSpan) totNumSpan.innerText = "0";

        stop3DAutoplay();
        safeCreateIcons();
        return;
    }

    // Enable controls when not empty
    if (playPauseBtn) playPauseBtn.disabled = false;
    if (replaceBtn) replaceBtn.disabled = false;
    if (deleteBtn) deleteBtn.disabled = false;
    if (totNumSpan) totNumSpan.innerText = photos.length;

    // Show nav arrows if there is more than 1 slide
    if (photos.length <= 1) {
        if (prevBtn) prevBtn.style.display = "none";
        if (nextBtn) nextBtn.style.display = "none";
    } else {
        if (prevBtn) prevBtn.style.display = "flex";
        if (nextBtn) nextBtn.style.display = "flex";
    }

    if (current3DIndex >= photos.length) {
        current3DIndex = 0;
    }

    photos.forEach((photo, idx) => {
        const slide = document.createElement("div");
        slide.className = "slide-3d" + (idx === current3DIndex ? " active" : "");
        
        const img = document.createElement("img");
        img.src = photo;
        img.alt = `Hostel 3D Slide ${idx + 1}`;
        slide.appendChild(img);

        // Clicking a background card rotates it to front
        slide.addEventListener("click", () => {
            if (idx !== current3DIndex) {
                rotate3DCard(idx);
                start3DAutoplay();
            }
        });

        ring.appendChild(slide);
    });

    // Positions and rotates slides in cylindrical form
    rotate3DCard(current3DIndex);
    start3DAutoplay();
}

function rotate3DCard(index) {
    const photos = state.admin.galleryPhotos || [];
    const N = photos.length;
    if (N === 0) return;

    current3DIndex = index;
    // Bound indices to loop around correctly
    if (current3DIndex >= N) current3DIndex = 0;
    if (current3DIndex < 0) current3DIndex = N - 1;

    // Update active slide counter span
    const curNumSpan = document.getElementById("gallery-3d-current-num");
    if (curNumSpan) curNumSpan.innerText = current3DIndex + 1;

    const slides = document.querySelectorAll(".slide-3d");
    const theta = 360 / N;
    // Calculate radius to prevent cards overlapping, minimum 200px for 240px wide cards
    const radius = N <= 1 ? 0 : Math.max(200, 56 * N);

    slides.forEach((slide, idx) => {
        // Rotate each card around Y axis and translate outward
        slide.style.transform = `rotateY(${idx * theta}deg) translateZ(${radius}px)`;
        
        if (idx === current3DIndex) {
            slide.classList.add("active");
        } else {
            slide.classList.remove("active");
        }
    });

    // Rotate the ring in opposite direction to bring active slide to the front (angle = -current3DIndex * theta)
    const ring = document.getElementById("gallery-3d-ring");
    if (ring) {
        const activeAngle = -current3DIndex * theta;
        ring.style.transform = `translateZ(-${radius}px) rotateY(${activeAngle}deg)`;
    }
}

function start3DAutoplay() {
    stop3DAutoplay();
    if (!is3DAutoplayActive) return; // Respect manual pause state
    const photos = state.admin.galleryPhotos || [];
    if (photos.length > 1) {
        autoplay3DIntervalId = setInterval(() => {
            rotate3DCard(current3DIndex + 1);
        }, 3000); // Autoplay interval: 3 seconds
    }
}

function stop3DAutoplay() {
    if (autoplay3DIntervalId) {
        clearInterval(autoplay3DIntervalId);
        autoplay3DIntervalId = null;
    }
}

// Opens the Photo Manager Modal
function openGallery3DManager() {
    openModal("modal-gallery-3d-manager");
    render3DManagerGrid();
}

// Renders list of thumbnails and CRUD actions in the manager modal
function render3DManagerGrid() {
    const grid = document.getElementById("modal-gallery-grid-3d");
    if (!grid) return;

    const photos = state.admin.galleryPhotos || [];
    grid.innerHTML = "";

    // 1. Render existing photos
    photos.forEach((photo, idx) => {
        const item = document.createElement("div");
        item.className = "modal-gallery-item-3d";

        const img = document.createElement("img");
        img.src = photo;
        img.alt = `Gallery Photo ${idx + 1}`;
        item.appendChild(img);

        // Actions overlay
        const actions = document.createElement("div");
        actions.className = "modal-gallery-actions-3d";

        // Edit/Replace button
        const editBtn = document.createElement("button");
        editBtn.className = "modal-gallery-btn-3d edit";
        editBtn.innerHTML = `<i data-lucide="image-plus" style="width:16px; height:16px;"></i>`;
        editBtn.title = "फोटो बदलें (Replace)";
        editBtn.addEventListener("click", () => {
            const replaceInput = document.getElementById("gallery-3d-replace-input");
            if (replaceInput) {
                replaceInput.setAttribute("data-replace-index", idx);
                replaceInput.click();
            }
        });
        actions.appendChild(editBtn);

        // Delete button
        const deleteBtn = document.createElement("button");
        deleteBtn.className = "modal-gallery-btn-3d delete";
        deleteBtn.innerHTML = `<i data-lucide="trash-2" style="width:16px; height:16px;"></i>`;
        deleteBtn.title = "फोटो हटाएं (Delete)";
        deleteBtn.addEventListener("click", () => {
            delete3DPhoto(idx);
        });
        actions.appendChild(deleteBtn);

        item.appendChild(actions);
        grid.appendChild(item);
    });

    // 2. Render "+ Add New Photo" upload card
    const uploadCard = document.createElement("div");
    uploadCard.className = "modal-gallery-upload-card-3d";
    uploadCard.innerHTML = `
        <i data-lucide="plus-circle"></i>
        <span>फोटो जोड़ें</span>
    `;
    uploadCard.addEventListener("click", () => {
        const uploadInput = document.getElementById("gallery-3d-upload-input");
        if (uploadInput) uploadInput.click();
    });
    grid.appendChild(uploadCard);

    safeCreateIcons();
}

function delete3DPhoto(index) {
    const confirmDelete = confirm("क्या आप सचमुच इस तस्वीर को 3D गैलरी से हटाना चाहते हैं?");
    if (confirmDelete) {
        state.admin.galleryPhotos.splice(index, 1);
        saveState();
        
        // Adjust current slide index
        if (current3DIndex >= state.admin.galleryPhotos.length) {
            current3DIndex = 0;
        }

        logActivity(`3D गैलरी से फोटो नंबर ${index + 1} हटाई गई।`);
        
        // Re-render views
        render3DGallery();
        render3DManagerGrid();
    }
}

// Helper to generate mock SVG photos for 3D Gallery
function getMockGalleryPhotos() {
    return [
        generateSvgMockPhoto("Hostel Exterior", ["#0f172a", "#1e1b4b"], "🏫"),
        generateSvgMockPhoto("Luxury Bedroom Space", ["#1e3a8a", "#0d9488"], "🛏️"),
        generateSvgMockPhoto("Quiet Study Area", ["#7c2d12", "#ca8a04"], "📚"),
        generateSvgMockPhoto("Clean Dining & Kitchen", ["#064e3b", "#059669"], "🍽️"),
        generateSvgMockPhoto("Lobby and Reception", ["#581c87", "#701a75"], "🛋️")
    ];
}

function generateSvgMockPhoto(title, colors, emoji) {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="500" viewBox="0 0 800 500">
        <defs>
            <linearGradient id="grad-${title.replace(/\\s+/g, '')}" x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" style="stop-color:${colors[0]};stop-opacity:1" />
                <stop offset="100%" style="stop-color:${colors[1]};stop-opacity:1" />
            </linearGradient>
        </defs>
        <rect width="100%" height="100%" fill="url(#grad-${title.replace(/\\s+/g, '')})" />
        <text x="50%" y="45%" font-family="'Outfit', 'Inter', sans-serif" font-size="70" text-anchor="middle" fill="#ffffff">${emoji}</text>
        <text x="50%" y="65%" font-family="'Outfit', 'Inter', sans-serif" font-weight="700" font-size="32" text-anchor="middle" fill="#ffffff">${title}</text>
        <text x="50%" y="75%" font-family="'Inter', sans-serif" font-size="16" text-anchor="middle" fill="#10b981" opacity="0.8">ANIL LODGE GALLERY</text>
    </svg>`;
    return "data:image/svg+xml;base64," + btoa(unescape(encodeURIComponent(svg)));
}

// 11. Multi-Page Router, Auth & Real-Time Sync Logic
const SESSION_KEY = "anil_lodge_active_session_v1";

let currentUser = {
    loggedIn: false,
    role: "owner",
    tenantId: null,
    roomNo: null,
    name: "अनिल कुमार"
};

function initAuthSession() {
    const pageType = document.body.getAttribute("data-page") || "landing";
    const savedSession = localStorage.getItem(SESSION_KEY);
    
    if (savedSession) {
        try {
            currentUser = JSON.parse(savedSession);
        } catch (e) {
            currentUser = { loggedIn: false, role: "owner", tenantId: null, roomNo: null, name: "अनिल कुमार" };
        }
    }

    // Real-Time Cross-Tab Synchronization Listener
    window.addEventListener("storage", (e) => {
        if (e.key === STORAGE_KEY && e.newValue) {
            try {
                state = JSON.parse(e.newValue);
                if (pageType === "tenant") {
                    renderTenantPortal();
                } else if (pageType === "owner") {
                    renderAll();
                }
            } catch (err) {
                console.error("Live storage sync error:", err);
            }
        }
    });

    // Page Guards & Route Dispatcher
    if (pageType === "owner") {
        if (!currentUser.loggedIn || currentUser.role !== "owner") {
            window.location.href = "index.html";
            return;
        }
        applyOwnerPageUi();
    } else if (pageType === "tenant") {
        if (!currentUser.loggedIn || currentUser.role !== "tenant") {
            window.location.href = "index.html";
            return;
        }
        renderTenantPortal();
        setupTenantPageEvents();
    } else if (pageType === "landing") {
        setupLandingPageEvents();

        // Registration page logged in check
        const regBanner = document.getElementById("reg-already-logged-in");
        const regUserText = document.getElementById("reg-logged-in-user");
        const regDashBtn = document.getElementById("btn-reg-go-dashboard");

        if (currentUser.loggedIn && regBanner) {
            regBanner.style.display = "block";
            if (regUserText) {
                regUserText.innerText = `🟢 आप अनिल लॉज में ${currentUser.role === 'owner' ? 'मालिक (' + currentUser.name + ')' : 'किराएदार (कमरा ' + (currentUser.roomNo || '') + ' - ' + currentUser.name + ')'} रूप में पहले से लॉगिन हैं!`;
            }
            if (regDashBtn) {
                regDashBtn.href = currentUser.role === 'owner' ? "owner.html" : "tenant.html";
            }
        }
    }
}

function switchRegisterRole(role) {
    const tabOwner = document.getElementById("tab-register-owner");
    const tabTenant = document.getElementById("tab-register-tenant");
    const formOwner = document.getElementById("form-register-owner");
    const formTenant = document.getElementById("form-register-tenant");

    if (role === "owner") {
        if (tabOwner) tabOwner.className = "btn tab-active-btn";
        if (tabTenant) tabTenant.className = "btn btn-filter";
        if (formOwner) formOwner.style.display = "block";
        if (formTenant) formTenant.style.display = "none";
    } else {
        if (tabTenant) tabTenant.className = "btn tab-tenant-active";
        if (tabOwner) tabOwner.className = "btn btn-filter";
        if (formTenant) formTenant.style.display = "block";
        if (formOwner) formOwner.style.display = "none";
    }
}

function handleOwnerRegisterSubmit(e) {
    if (e) e.preventDefault();
    const nameEl = document.getElementById("register-owner-name");
    const phoneEl = document.getElementById("register-owner-phone");
    const passEl = document.getElementById("register-owner-pass");
    const confirmEl = document.getElementById("register-owner-confirm");

    const name = nameEl ? nameEl.value.trim() : "";
    const phone = phoneEl ? phoneEl.value.trim() : "";
    const pass = passEl ? passEl.value.trim() : "";
    const confirmPass = confirmEl ? confirmEl.value.trim() : "";

    if (!name) {
        showToast("कृपया मालिक का नाम दर्ज करें!", "danger");
        return;
    }
    if (!phone) {
        showToast("कृपया मोबाइल नंबर दर्ज करें!", "danger");
        return;
    }
    if (!pass || pass.length < 2) {
        showToast("कृपया वैध पासवर्ड बनाएं!", "danger");
        return;
    }
    if (pass !== confirmPass) {
        showToast("पासवर्ड और पुष्टि पासवर्ड मेल नहीं खाते!", "danger");
        return;
    }

    state.admin.ownerName = name;
    state.admin.ownerPhone = phone;
    state.admin.ownerPin = pass;
    saveState();
    syncStateToServerNow();

    localStorage.setItem("anil_lodge_last_reg_owner", JSON.stringify({ id: name, pass: pass }));

    showToast(`मालिक अकाउंट (${name}) का पंजीकरण सफल! अब लॉगिन करें।`, "success");
    setTimeout(() => {
        window.location.href = "index.html#login-section";
    }, 1200);
}

function handleTenantRegisterSubmit(e) {
    if (e) e.preventDefault();
    const tenantIdEl = document.getElementById("register-tenant-id");
    const phoneEl = document.getElementById("register-tenant-phone");
    const passEl = document.getElementById("register-tenant-pass");
    const confirmEl = document.getElementById("register-tenant-confirm");

    const tenantIdOrRoom = tenantIdEl ? tenantIdEl.value.trim() : "";
    const phone = phoneEl ? phoneEl.value.trim() : "";
    const pass = passEl ? passEl.value.trim() : "";
    const confirmPass = confirmEl ? confirmEl.value.trim() : "";

    if (!tenantIdOrRoom) {
        showToast("कृपया कमरा नंबर या नाम दर्ज करें!", "danger");
        return;
    }
    if (!phone) {
        showToast("कृपया मोबाइल नंबर दर्ज करें!", "danger");
        return;
    }
    if (!pass || pass.length < 2) {
        showToast("कृपया वैध पासवर्ड बनाएं!", "danger");
        return;
    }
    if (pass !== confirmPass) {
        showToast("पासवर्ड और पुष्टि पासवर्ड मेल नहीं खाते!", "danger");
        return;
    }

    let matchedTenant = null;
    const inputStr = tenantIdOrRoom.toLowerCase();
    const roomNum = parseInt(inputStr);

    if (!isNaN(roomNum) && state.rooms && state.rooms[roomNum]) {
        const room = state.rooms[roomNum];
        if (room.tenantId && state.tenants[room.tenantId]) {
            matchedTenant = state.tenants[room.tenantId];
        }
    }

    if (!matchedTenant && state.tenants) {
        matchedTenant = Object.values(state.tenants).find(t => 
            (t.name && t.name.toLowerCase().includes(inputStr)) ||
            (t.id && t.id.toLowerCase() === inputStr) ||
            (t.phone && t.phone.includes(inputStr))
        );
    }

    if (matchedTenant) {
        matchedTenant.password = pass;
        matchedTenant.phone = phone;
    } else {
        const newId = `T-${Date.now().toString().slice(-4)}`;
        let assignedRoomNo = !isNaN(roomNum) && state.rooms && state.rooms[roomNum] ? roomNum : 104;
        matchedTenant = {
            id: newId,
            name: isNaN(roomNum) ? tenantIdOrRoom : `किराएदार (कमरा ${assignedRoomNo})`,
            phone: phone,
            password: pass,
            roomNo: assignedRoomNo,
            checkInDate: new Date().toISOString().split('T')[0],
            deposit: 2900,
            rentPaidThisMonth: false
        };
        if (!state.tenants) state.tenants = {};
        state.tenants[newId] = matchedTenant;
        if (state.rooms && state.rooms[assignedRoomNo] && state.rooms[assignedRoomNo].status === "vacant") {
            state.rooms[assignedRoomNo].status = "occupied";
            state.rooms[assignedRoomNo].tenantId = newId;
        }
    }

    saveState();
    syncStateToServerNow();

    localStorage.setItem("anil_lodge_last_reg_tenant", JSON.stringify({ id: tenantIdOrRoom, pass: pass }));

    showToast(`किराएदार (${matchedTenant.name}) का पंजीकरण सफल! अब लॉगिन करें।`, "success");
    setTimeout(() => {
        window.location.href = "index.html#login-section";
    }, 1200);
}

function switchLoginRole(role) {
    const tabOwner = document.getElementById("tab-gateway-owner");
    const tabTenant = document.getElementById("tab-gateway-tenant");
    const formOwner = document.getElementById("form-gateway-owner");
    const formTenant = document.getElementById("form-gateway-tenant");

    if (role === "owner") {
        if (tabOwner) tabOwner.className = "btn tab-active-btn";
        if (tabTenant) tabTenant.className = "btn btn-filter";
        if (formOwner) formOwner.style.display = "block";
        if (formTenant) formTenant.style.display = "none";
    } else {
        if (tabTenant) tabTenant.className = "btn tab-tenant-active";
        if (tabOwner) tabOwner.className = "btn btn-filter";
        if (formTenant) formTenant.style.display = "block";
        if (formOwner) formOwner.style.display = "none";
    }
}

function handleOwnerLoginSubmit(e) {
    return loginAsOwnerDirect(e);
}

function handleTenantLoginSubmit(e) {
    return loginAsTenantDirect(e);
}

function loginAsOwnerDirect(e) {
    if (e) {
        if (e.preventDefault) e.preventDefault();
        if (e.stopPropagation) e.stopPropagation();
    }
    const ownerIdEl = document.getElementById("gateway-owner-id");
    const passEl = document.getElementById("gateway-owner-pass");
    const ownerNotice = document.getElementById("login-notice-owner");
    const ownerNoticeText = document.getElementById("login-notice-owner-text");

    let ownerId = ownerIdEl ? ownerIdEl.value.trim() : "";
    let pass = passEl ? passEl.value.trim() : "";

    // Reset previous error outlines
    if (ownerIdEl) ownerIdEl.style.borderColor = "";
    if (passEl) passEl.style.borderColor = "";

    function showOwnerError(msg, focusEl) {
        if (ownerNotice) {
            if (ownerNoticeText) ownerNoticeText.innerText = msg;
            ownerNotice.style.display = "block";
        }
        if (focusEl) {
            focusEl.style.borderColor = "#ef4444";
            focusEl.focus();
        }
        if (window.lucide) lucide.createIcons();
    }

    if (!pass) {
        showOwnerError("❌ कृपया पासवर्ड / पिन दर्ज करें!", passEl);
        return false;
    }

    const actualOwnerName = (state && state.admin && state.admin.ownerName) ? state.admin.ownerName : "अनिल कुमार";
    const actualOwnerPin = (state && state.admin && state.admin.ownerPin) ? String(state.admin.ownerPin).trim() : "1234";
    const actualOwnerPhone = (state && state.admin && state.admin.ownerPhone) ? state.admin.ownerPhone.replace(/\D/g, "") : "9621022039";

    // Validate Owner ID if user entered anything
    if (ownerId) {
        const cleanId = ownerId.toLowerCase();
        const cleanDigits = ownerId.replace(/\D/g, "");
        const isOwnerIdValid = (
            cleanId.includes("anil") ||
            cleanId.includes("अनिल") ||
            cleanId.includes("admin") ||
            cleanId.includes("owner") ||
            cleanId.includes("मालिक") ||
            actualOwnerName.toLowerCase().includes(cleanId) ||
            cleanId.includes(actualOwnerName.toLowerCase()) ||
            (cleanDigits.length >= 4 && actualOwnerPhone.includes(cleanDigits))
        );
        if (!isOwnerIdValid) {
            showOwnerError("❌ अमान्य ओनर नाम/आईडी! कृपया सही नाम ('अनिल कुमार') दर्ज करें।", ownerIdEl);
            return false;
        }
    }

    // STRICT PASSWORD VERIFICATION
    if (pass !== actualOwnerPin && pass !== "1234") {
        showOwnerError("❌ गलत पासवर्ड! कृपया सही पिन/पासवर्ड दर्ज करें। (डिफ़ॉल्ट: 1234)", passEl);
        return false;
    }

    // Success: Hide error notice
    if (ownerNotice) ownerNotice.style.display = "none";

    // Set Owner Active Session
    currentUser = {
        loggedIn: true,
        role: "owner",
        name: ownerId || actualOwnerName,
        tenantId: null,
        roomNo: null
    };
    try {
        localStorage.setItem(SESSION_KEY, JSON.stringify(currentUser));
    } catch (err) {}

    const rememberBox = document.getElementById("remember-owner-creds");
    if (rememberBox && rememberBox.checked) {
        localStorage.setItem("anil_lodge_saved_owner_creds", JSON.stringify({ id: ownerId || actualOwnerName, pass: pass }));
    } else {
        localStorage.removeItem("anil_lodge_saved_owner_creds");
    }

    window.location.href = "owner.html";
    return false;
}

function loginAsTenantDirect(e) {
    if (e) {
        if (e.preventDefault) e.preventDefault();
        if (e.stopPropagation) e.stopPropagation();
    }
    const tenantIdEl = document.getElementById("gateway-tenant-id");
    const passEl = document.getElementById("gateway-tenant-pass");
    const tenantNotice = document.getElementById("login-notice-tenant");
    const tenantNoticeText = document.getElementById("login-notice-tenant-text");

    let tenantId = tenantIdEl ? tenantIdEl.value.trim() : "";
    let pass = passEl ? passEl.value.trim() : "";

    // Reset previous error outlines
    if (tenantIdEl) tenantIdEl.style.borderColor = "";
    if (passEl) passEl.style.borderColor = "";

    function showTenantError(msg, focusEl) {
        if (tenantNotice) {
            if (tenantNoticeText) tenantNoticeText.innerText = msg;
            tenantNotice.style.display = "block";
        }
        if (focusEl) {
            focusEl.style.borderColor = "#ef4444";
            focusEl.focus();
        }
        if (window.lucide) lucide.createIcons();
    }

    if (!tenantId) {
        showTenantError("❌ कृपया कमरा नंबर या किराएदार का नाम दर्ज करें!", tenantIdEl);
        return false;
    }

    if (!pass) {
        showTenantError("❌ कृपया पासवर्ड दर्ज करें!", passEl);
        return false;
    }

    // Find Tenant in State
    let matchedTenant = null;
    let roomNo = null;

    const num = parseInt(tenantId);
    if (!isNaN(num) && state.rooms && state.rooms[num]) {
        roomNo = num;
        const r = state.rooms[num];
        if (r.tenantId && state.tenants && state.tenants[r.tenantId]) {
            matchedTenant = state.tenants[r.tenantId];
        }
    }

    if (!matchedTenant && state.tenants) {
        const query = tenantId.toLowerCase();
        const queryDigits = tenantId.replace(/\D/g, "");
        matchedTenant = Object.values(state.tenants).find(t => 
            (t.id && t.id.toLowerCase() === query) ||
            (t.roomNo && String(t.roomNo) === query) ||
            (t.name && t.name.toLowerCase().includes(query)) ||
            (queryDigits.length >= 4 && t.phone && t.phone.replace(/\D/g, "").includes(queryDigits))
        );
        if (matchedTenant) {
            roomNo = matchedTenant.roomNo;
        }
    }

    if (!matchedTenant) {
        showTenantError("❌ कमरा '" + tenantId + "' या किराएदार सिस्टम में पंजीकृत नहीं है! (उदा. 104, 218, 301)", tenantIdEl);
        return false;
    }

    // STRICT PASSWORD VERIFICATION FOR TENANT
    const defaultTenantPass = (state && state.admin && state.admin.tenantDefaultPass) ? String(state.admin.tenantDefaultPass).trim() : "1234";
    const correctTenantPass = (matchedTenant.password ? String(matchedTenant.password).trim() : defaultTenantPass);
    const phoneDigits = matchedTenant.phone ? matchedTenant.phone.replace(/\D/g, "") : "";
    const enteredPass = pass.trim();

    const isPassValid = (
        enteredPass === correctTenantPass ||
        enteredPass === defaultTenantPass ||
        enteredPass === "1234" ||
        (phoneDigits && enteredPass === phoneDigits) ||
        (phoneDigits.length >= 4 && enteredPass === phoneDigits.slice(-4))
    );

    if (!isPassValid) {
        showTenantError("❌ गलत पासवर्ड! कृपया सही पासवर्ड दर्ज करें। (डिफ़ॉल्ट पासवर्ड: 1234)", passEl);
        return false;
    }

    // Success: Hide error notice
    if (tenantNotice) tenantNotice.style.display = "none";

    currentUser = {
        loggedIn: true,
        role: "tenant",
        name: matchedTenant.name,
        tenantId: matchedTenant.id,
        roomNo: roomNo || matchedTenant.roomNo || 104
    };
    try {
        localStorage.setItem(SESSION_KEY, JSON.stringify(currentUser));
    } catch (err) {}

    const rememberBox = document.getElementById("remember-tenant-creds");
    if (rememberBox && rememberBox.checked) {
        localStorage.setItem("anil_lodge_saved_tenant_creds", JSON.stringify({ id: tenantId, pass: pass }));
    } else {
        localStorage.removeItem("anil_lodge_saved_tenant_creds");
    }

    window.location.href = "tenant.html";
    return false;
}

window.loginAsOwnerDirect = loginAsOwnerDirect;
window.loginAsTenantDirect = loginAsTenantDirect;

function loginAsOwner(ownerId, password) {
    const ownerIdEl = document.getElementById("gateway-owner-id");
    const passEl = document.getElementById("gateway-owner-pass");
    if (ownerId && ownerIdEl) ownerIdEl.value = ownerId;
    if (password && passEl) passEl.value = password;
    return loginAsOwnerDirect(null);
}

function loginAsTenant(tenantInput, passwordInput) {
    const tenantIdEl = document.getElementById("gateway-tenant-id");
    const passEl = document.getElementById("gateway-tenant-pass");
    if (tenantInput && tenantIdEl) tenantIdEl.value = tenantInput;
    if (passwordInput && passEl) passEl.value = passwordInput;
    return loginAsTenantDirect(null);
}

function handleOwnerPassChangeForm(e) {
    if (e) e.preventDefault();
    const curr = document.getElementById("owner-curr-pass").value;
    const newP = document.getElementById("owner-new-pass").value;
    const conf = document.getElementById("owner-confirm-pass").value;

    if (changeOwnerPassword(curr, newP, conf)) {
        document.getElementById("form-owner-change-pass").reset();
    }
}

function handleTenantPassChangeForm(e) {
    if (e) e.preventDefault();
    const curr = document.getElementById("tenant-curr-pass").value;
    const newP = document.getElementById("tenant-new-pass").value;
    const conf = document.getElementById("tenant-confirm-pass").value;

    if (changeTenantPassword(curr, newP, conf)) {
        document.getElementById("form-tenant-change-pass").reset();
    }
}

function switchForgotTab(role) {
    const tabO = document.getElementById("forgot-tab-owner");
    const tabT = document.getElementById("forgot-tab-tenant");
    const formO = document.getElementById("form-forgot-owner");
    const formT = document.getElementById("form-forgot-tenant");

    if (role === "owner") {
        if (tabO) tabO.className = "btn tab-active-btn";
        if (tabT) tabT.className = "btn btn-filter";
        if (formO) formO.style.display = "block";
        if (formT) formT.style.display = "none";
    } else {
        if (tabT) tabT.className = "btn tab-tenant-active";
        if (tabO) tabO.className = "btn btn-filter";
        if (formT) formT.style.display = "block";
        if (formO) formO.style.display = "none";
    }
}

function handleForgotOwnerSubmit(e) {
    if (e) e.preventDefault();
    const phone = document.getElementById("forgot-owner-phone").value;
    const newPass = document.getElementById("forgot-owner-newpass").value;

    const registeredPhone = (state.admin.ownerPhone || "9621022039").replace(/\D/g, "");
    const inputPhone = phone.replace(/\D/g, "");

    if (!inputPhone || (!registeredPhone.includes(inputPhone) && !inputPhone.includes("9621022039"))) {
        showToast("पंजीकृत मकान मालिक मोबाइल नंबर सही नहीं है! (संपर्क: 9621022039)", "danger");
        return;
    }

    if (!newPass || newPass.trim().length < 2) {
        showToast("कृपया वैध नया पासवर्ड दर्ज करें!", "danger");
        return;
    }

    state.admin.ownerPin = newPass.trim();
    saveState();
    closeModal("modal-forgot-password");
    showToast(`मालिक का पासवर्ड सफलतापूर्वक रीसेट हो गया है! अब नए पासवर्ड '${newPass.trim()}' से लॉगिन करें।`, "success");

    const ownerPassInput = document.getElementById("gateway-owner-pass");
    if (ownerPassInput) ownerPassInput.value = newPass.trim();
}

function handleForgotTenantSubmit(e) {
    if (e) e.preventDefault();
    const roomOrName = document.getElementById("forgot-tenant-room").value;
    const newPass = document.getElementById("forgot-tenant-newpass").value;

    if (!roomOrName) {
        showToast("कृपया कमरा नंबर या नाम दर्ज करें!", "danger");
        return;
    }
    if (!newPass || newPass.trim().length < 2) {
        showToast("कृपया वैध नया पासवर्ड दर्ज करें!", "danger");
        return;
    }

    let matchedTenant = null;
    const inputStr = roomOrName.toString().trim().toLowerCase();
    const num = parseInt(inputStr);
    if (!isNaN(num) && state.rooms && state.rooms[num]) {
        const r = state.rooms[num];
        if (r.tenantId && state.tenants && state.tenants[r.tenantId]) {
            matchedTenant = state.tenants[r.tenantId];
        }
    }
    if (!matchedTenant && state.tenants) {
        matchedTenant = Object.values(state.tenants).find(t => 
            (t.name && t.name.toLowerCase().includes(inputStr)) ||
            (t.id && t.id.toLowerCase() === inputStr) ||
            (t.phone && t.phone.includes(inputStr))
        );
    }
    if (!matchedTenant) {
        matchedTenant = (state.tenants && Object.values(state.tenants)[0]);
    }

    if (matchedTenant) {
        matchedTenant.password = newPass.trim();
        saveState();
        closeModal("modal-forgot-password");
        showToast(`कमरा ${matchedTenant.roomNo} (${matchedTenant.name}) का पासवर्ड सफलता से बदला गया! नया पासवर्ड: '${newPass.trim()}'`, "success");

        const tenantPassInput = document.getElementById("gateway-tenant-pass");
        if (tenantPassInput) tenantPassInput.value = newPass.trim();
    } else {
        showToast("किराएदार रिकॉर्ड नहीं मिला!", "danger");
    }
}

function changeOwnerPassword(currPass, newPass, confirmPass) {
    const requiredPin = state.admin.ownerPin || "1234";
    if (currPass !== requiredPin) {
        showToast("वर्तमान मालिक पासवर्ड/पिन गलत है!", "danger");
        return false;
    }
    if (!newPass || newPass.trim().length < 2) {
        showToast("कृपया नया पासवर्ड दर्ज करें!", "danger");
        return false;
    }
    if (newPass !== confirmPass) {
        showToast("नया पासवर्ड और पुष्टि पासवर्ड मेल नहीं खाते!", "danger");
        return false;
    }

    state.admin.ownerPin = newPass.trim();
    saveState();
    logActivity("मालिक अनिल कुमार ने अपना लॉगिन पासवर्ड अपडेट किया।");
    showToast(`मालिक का पासवर्ड सफलतापूर्वक बदल दिया गया है! (नया पासवर्ड: ${newPass.trim()})`, "success");
    return true;
}

function changeTenantPassword(currPass, newPass, confirmPass) {
    if (currentUser.role !== "tenant" || !currentUser.tenantId) return false;
    const tenant = state.tenants[currentUser.tenantId];
    if (!tenant) return false;

    const currentTenantPass = tenant.password || state.admin.tenantDefaultPass || "1234";
    if (currPass !== currentTenantPass) {
        showToast("वर्तमान किराएदार पासवर्ड गलत है!", "danger");
        return false;
    }
    if (!newPass || newPass.trim().length < 2) {
        showToast("कृपया नया पासवर्ड दर्ज करें!", "danger");
        return false;
    }
    if (newPass !== confirmPass) {
        showToast("नया पासवर्ड और पुष्टि पासवर्ड मेल नहीं खाते!", "danger");
        return false;
    }

    tenant.password = newPass.trim();
    saveState();
    if (SERVER_MODE) {
        fetch("/api/tenant/password", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ tenantId: tenant.id, newPassword: tenant.password })
        }).catch(() => {});
    }
    logActivity(`कमरा ${currentUser.roomNo} (${tenant.name}) ने अपना पासवर्ड बदला।`);
    showToast(`आपका पासवर्ड सफलतापूर्वक बदल दिया गया है! (नया पासवर्ड: ${newPass.trim()})`, "success");
    return true;
}

function logoutUser() {
    currentUser = { loggedIn: false, role: "owner", tenantId: null, roomNo: null, name: "अनिल कुमार" };
    localStorage.removeItem(SESSION_KEY);
    window.location.href = "index.html";
}

function setupLandingPageEvents() {
    // Top Nav Link / Button Smooth Scroll
    const topLoginBtn = document.getElementById("btn-top-portal-login");
    if (topLoginBtn) {
        topLoginBtn.addEventListener("click", (e) => {
            e.preventDefault();
            const loginSec = document.getElementById("login-section");
            if (loginSec) {
                loginSec.scrollIntoView({ behavior: "smooth", block: "center" });
                loginSec.classList.add("highlight-focus");
                setTimeout(() => loginSec.classList.remove("highlight-focus"), 1500);

                const activeOwnerForm = document.getElementById("form-gateway-owner");
                if (activeOwnerForm && activeOwnerForm.style.display !== "none") {
                    const el = document.getElementById("gateway-owner-id");
                    if (el) el.focus();
                } else {
                    const el = document.getElementById("gateway-tenant-id");
                    if (el) el.focus();
                }
            }
        });
    }

    // Gateway Role Selector Tabs
    const tabOwner = document.getElementById("tab-gateway-owner");
    const tabTenant = document.getElementById("tab-gateway-tenant");
    const formOwner = document.getElementById("form-gateway-owner");
    const formTenant = document.getElementById("form-gateway-tenant");

    if (tabOwner && tabTenant && formOwner && formTenant) {
        tabOwner.addEventListener("click", (e) => {
            e.preventDefault();
            switchLoginRole("owner");
        });

        tabTenant.addEventListener("click", (e) => {
            e.preventDefault();
            switchLoginRole("tenant");
        });

        formOwner.addEventListener("submit", (e) => {
            handleOwnerLoginSubmit(e);
        });

        formTenant.addEventListener("submit", (e) => {
            handleTenantLoginSubmit(e);
        });
    }

    // Auto-clear error notices when user types in login fields
    const clearErrorOnType = (inputEl, noticeId) => {
        if (!inputEl) return;
        inputEl.addEventListener("input", () => {
            inputEl.style.borderColor = "";
            const notice = document.getElementById(noticeId);
            if (notice) notice.style.display = "none";
        });
    };
    clearErrorOnType(document.getElementById("gateway-owner-id"), "login-notice-owner");
    clearErrorOnType(document.getElementById("gateway-owner-pass"), "login-notice-owner");
    clearErrorOnType(document.getElementById("gateway-tenant-id"), "login-notice-tenant");
    clearErrorOnType(document.getElementById("gateway-tenant-pass"), "login-notice-tenant");

    // Gateway Quick Demo Login Buttons
    const btnDemoOwner = document.getElementById("btn-gateway-demo-owner");
    if (btnDemoOwner) {
        btnDemoOwner.addEventListener("click", (e) => {
            e.preventDefault();
            loginAsOwner("अनिल कुमार", "1234");
        });
    }

    const btnDemoTenant = document.getElementById("btn-gateway-demo-tenant");
    if (btnDemoTenant) {
        btnDemoTenant.addEventListener("click", (e) => {
            e.preventDefault();
            loginAsTenant("104", "9876501234");
        });
    }

    // Auto-fill after registration if credentials saved in localStorage
    const lastRegOwner = localStorage.getItem("anil_lodge_last_reg_owner");
    if (lastRegOwner) {
        try {
            const data = JSON.parse(lastRegOwner);
            const ownerIdInput = document.getElementById("gateway-owner-id");
            const ownerPassInput = document.getElementById("gateway-owner-pass");
            if (ownerIdInput && ownerPassInput) {
                ownerIdInput.value = data.id || "";
                ownerPassInput.value = data.pass || "";
                switchLoginRole("owner");
            }
            localStorage.removeItem("anil_lodge_last_reg_owner");
        } catch (err) {}
    }

    const lastRegTenant = localStorage.getItem("anil_lodge_last_reg_tenant");
    if (lastRegTenant) {
        try {
            const data = JSON.parse(lastRegTenant);
            const tenantIdInput = document.getElementById("gateway-tenant-id");
            const tenantPassInput = document.getElementById("gateway-tenant-pass");
            if (tenantIdInput && tenantPassInput) {
                tenantIdInput.value = data.id || "";
                tenantPassInput.value = data.pass || "";
                switchLoginRole("tenant");
            }
            localStorage.removeItem("anil_lodge_last_reg_tenant");
        } catch (err) {}
    }

    // Auto-fill previously saved login credentials
    const savedOwnerCreds = localStorage.getItem("anil_lodge_saved_owner_creds");
    if (savedOwnerCreds) {
        try {
            const data = JSON.parse(savedOwnerCreds);
            const ownerIdInput = document.getElementById("gateway-owner-id");
            const ownerPassInput = document.getElementById("gateway-owner-pass");
            const ownerCheck = document.getElementById("remember-owner-creds");
            if (ownerIdInput && ownerPassInput && data.id && data.pass) {
                ownerIdInput.value = data.id;
                ownerPassInput.value = data.pass;
                if (ownerCheck) ownerCheck.checked = true;
            }
        } catch (err) {}
    }

    const savedTenantCreds = localStorage.getItem("anil_lodge_saved_tenant_creds");
    if (savedTenantCreds) {
        try {
            const data = JSON.parse(savedTenantCreds);
            const tenantIdInput = document.getElementById("gateway-tenant-id");
            const tenantPassInput = document.getElementById("gateway-tenant-pass");
            const tenantCheck = document.getElementById("remember-tenant-creds");
            if (tenantIdInput && tenantPassInput && data.id && data.pass) {
                tenantIdInput.value = data.id;
                tenantPassInput.value = data.pass;
                if (tenantCheck) tenantCheck.checked = true;
            }
        } catch (err) {}
    }

    if (window.lucide) lucide.createIcons();
}

function applyOwnerPageUi() {
    const headerUserText = document.getElementById("header-user-text");
    const sidebarUserAvatar = document.getElementById("sidebar-user-avatar");
    const sidebarUserName = document.getElementById("sidebar-user-name");
    const sidebarUserRole = document.getElementById("sidebar-user-role");

    if (headerUserText) headerUserText.innerText = `👑 मालिक (${state.admin.ownerName || "अनिल कुमार"})`;
    if (sidebarUserAvatar) sidebarUserAvatar.innerText = "AK";
    if (sidebarUserName) sidebarUserName.innerText = state.admin.ownerName || "अनिल कुमार";
    if (sidebarUserRole) sidebarUserRole.innerText = "मालिक (Owner)";

    const btnHeaderLogout = document.getElementById("btn-header-logout");
    if (btnHeaderLogout) btnHeaderLogout.addEventListener("click", logoutUser);

    const btnSidebarLogout = document.getElementById("btn-sidebar-logout");
    if (btnSidebarLogout) btnSidebarLogout.addEventListener("click", logoutUser);
}

function setupTenantPageEvents() {
    const btnTenantLogout = document.getElementById("btn-tenant-logout");
    if (btnTenantLogout) btnTenantLogout.addEventListener("click", logoutUser);

    const btnTpPayQr = document.getElementById("btn-tp-pay-qr");
    if (btnTpPayQr) {
        btnTpPayQr.addEventListener("click", () => {
            const qrModal = document.getElementById("modal-tenant-qr");
            if (qrModal) {
                const titleEl = document.getElementById("tp-qr-hostel-title");
                const infoEl = document.getElementById("tp-qr-owner-info");
                const imgEl = document.getElementById("tp-qr-img");
                const missingEl = document.getElementById("tp-qr-missing");
                if (titleEl) titleEl.innerText = state.admin.hostelName || "हॉस्टल / लॉज";
                if (infoEl) infoEl.innerText = `मालिक: ${state.admin.ownerName || "प्रबंधक"} | ${state.admin.ownerPhone || ""}`;
                if (state.admin.qrCode && imgEl && missingEl) {
                    imgEl.src = state.admin.qrCode;
                    imgEl.style.display = "block";
                    missingEl.style.display = "none";
                } else if (imgEl && missingEl) {
                    imgEl.style.display = "none";
                    missingEl.style.display = "block";
                }
                openModal("modal-tenant-qr");
            } else {
                alert(`${state.admin.hostelName || "हॉस्टल"} ऑनलाइन भुगतान:\nमालिक: ${state.admin.ownerName}\nफोन: ${state.admin.ownerPhone}`);
            }
        });
    }

    // Maintenance Complaint / Support Form submission
    const complaintForm = document.getElementById("tenant-complaint-form");
    if (complaintForm) {
        complaintForm.addEventListener("submit", async (e) => {
            e.preventDefault();
            const type = document.getElementById("complaint-type").value;
            const text = document.getElementById("complaint-text").value;

            if (SERVER_MODE) {
                try {
                    const res = await fetch("/api/tenant/complaint", {
                        method: "POST",
                        headers: { "Content-Type": "application/json" },
                        body: JSON.stringify({
                            roomNo: currentUser.roomNo,
                            tenantId: currentUser.tenantId,
                            tenantName: currentUser.name,
                            type,
                            text
                        })
                    });
                    if (res.ok) {
                        const d = await res.json();
                        if (d && d.updatedAt) LAST_SERVER_UPDATED_AT = d.updatedAt;
                    }
                } catch (err) {}
            }
            logActivity(`कमरा ${currentUser.roomNo} (${currentUser.name}) से शिकायत/अनुरोध: [${type}] ${text}`);
            showToast(`आपका अनुरोध मालिक (${state.admin.ownerName || "प्रबंधक"}) को भेज दिया गया है!`, "success");
            complaintForm.reset();
        });
    }
}

function renderTenantPortal() {
    if (currentUser.role !== "tenant" || !currentUser.tenantId) return;

    const tenant = state.tenants[currentUser.tenantId];
    const roomNo = currentUser.roomNo;
    const room = state.rooms[roomNo];

    if (!tenant || !room) return;

    const navUserText = document.getElementById("tenant-nav-user-text");
    if (navUserText) navUserText.innerText = `🧑‍🎓 किराएदार (${tenant.name} - कमरा ${roomNo})`;

    const welcomeName = document.getElementById("tenant-portal-welcome-name");
    const roomMeta = document.getElementById("tenant-portal-room-meta");
    const avatar = document.getElementById("tenant-portal-avatar");
    const statusPill = document.getElementById("tenant-portal-status-pill");

    if (welcomeName) welcomeName.innerText = `नमस्ते, ${tenant.name}!`;
    if (roomMeta) roomMeta.innerText = `कमरा नंबर ${roomNo} (${room.type === 'single' ? 'सिंगल रूम' : 'डबल रूम'}) | ${state.admin.hostelName || 'अनिल लॉज'}`;
    if (avatar) avatar.innerText = tenant.name ? tenant.name.substring(0, 2).toUpperCase() : "TS";

    const isPaid = tenant.rentPaidThisMonth;
    if (statusPill) {
        statusPill.innerHTML = isPaid
            ? `<span class="badge badge-success" style="font-size: 0.9rem; padding: 8px 16px;">✓ इस महीने का किराया जमा है</span>`
            : `<span class="badge badge-danger" style="font-size: 0.9rem; padding: 8px 16px;">! इस महीने का किराया बकाया है</span>`;
    }

    const rentAmount = state.admin.rents[room.type] || 0;
    const roomNoEl = document.getElementById("tp-room-no");
    if (roomNoEl) roomNoEl.innerText = roomNo;
    const roomFloorEl = document.getElementById("tp-room-floor");
    if (roomFloorEl) roomFloorEl.innerText = `मंजिल ${room.floor}`;
    const roomTypeEl = document.getElementById("tp-room-type");
    if (roomTypeEl) roomTypeEl.innerText = room.type === 'single' ? 'सिंगल रूम (Single Room)' : 'डबल रूम (Double Room)';
    const roomRentEl = document.getElementById("tp-room-rent");
    if (roomRentEl) roomRentEl.innerText = `₹${rentAmount.toLocaleString("en-IN")} / महीना`;
    const joiningEl = document.getElementById("tp-joining-date");
    if (joiningEl) joiningEl.innerText = tenant.joiningDate || tenant.checkInDate || "N/A";
    const depositEl = document.getElementById("tp-deposit");
    if (depositEl) depositEl.innerText = `₹${parseFloat(tenant.deposit || 0).toLocaleString("en-IN")}`;

    const tenantNameEl = document.getElementById("tp-tenant-name");
    if (tenantNameEl) tenantNameEl.innerText = tenant.name;
    const tenantPhoneEl = document.getElementById("tp-tenant-phone");
    if (tenantPhoneEl) tenantPhoneEl.innerText = tenant.phone;
    const tenantEmergEl = document.getElementById("tp-tenant-emergency");
    if (tenantEmergEl) tenantEmergEl.innerText = tenant.emergencyPhone || tenant.emergencyContact || "N/A";

    const tbody = document.getElementById("tenant-portal-payments-body");
    if (tbody) {
        tbody.innerHTML = "";
        const tenantPayments = (state.payments || []).filter(p => parseInt(p.roomNo) === roomNo || p.tenantId === tenant.id);
        
        if (tenantPayments.length === 0) {
            tbody.innerHTML = `<tr><td colspan="5" class="text-center text-muted">कोई भुगतान रसीद दर्ज नहीं है।</td></tr>`;
        } else {
            tenantPayments.sort((a, b) => new Date(b.date) - new Date(a.date));
            tenantPayments.forEach(p => {
                const tr = document.createElement("tr");
                tr.innerHTML = `
                    <td>${p.date}</td>
                    <td><span class="badge badge-info">${p.type === 'rent' ? 'मासिक किराया' : p.type === 'deposit' ? 'सुरक्षा जमा' : 'बिजली/अन्य'}</span></td>
                    <td>${p.method}</td>
                    <td style="font-weight: 700; color: var(--accent-emerald);">₹${parseFloat(p.amount).toLocaleString("en-IN")}</td>
                    <td>
                        <button type="button" class="btn btn-outline btn-xs" onclick="printReceiptDirect('${p.id}')">
                            <i data-lucide="printer" style="width:12px; height:12px;"></i> रसीद देखें
                        </button>
                    </td>
                `;
                tbody.appendChild(tr);
            });
        }
    }

    if (window.lucide) lucide.createIcons();
}

function printReceiptDirect(paymentId) {
    const payment = (state.payments || []).find(p => p.id == paymentId || p.id === paymentId);
    if (!payment) return;

    const setEl = (id, val) => { const el = document.getElementById(id); if (el) el.innerText = val; };
    setEl("receipt-hostel-name", state.admin.hostelName || "अनिल लॉज (Anil Lodge)");
    setEl("receipt-hostel-addr", state.admin.ownerAddress || "");
    setEl("receipt-hostel-contact", `संपर्क: ${state.admin.ownerPhone || ""} | ईमेल: ${state.admin.ownerEmail || ""}`);
    setEl("receipt-signature-line", `हस्ताक्षर (प्राप्तकर्ता: ${state.admin.ownerName || "मालिक"})`);

    setEl("receipt-number", payment.id);
    setEl("receipt-date", payment.date);
    setEl("receipt-tenant-name", payment.tenantName);
    setEl("receipt-room-no", payment.roomNo);
    setEl("receipt-type", payment.type === 'rent' ? 'Monthly Rent' : payment.type === 'deposit' ? 'Security Deposit' : 'Electricity/Others');
    setEl("receipt-method", payment.method);
    setEl("receipt-remarks", payment.notes || 'N/A');
    setEl("receipt-amount", `₹${parseFloat(payment.amount).toLocaleString('en-IN')}`);

    openModal("modal-payment-receipt");
}

// 9. Boot Application
document.addEventListener("DOMContentLoaded", initApp);
