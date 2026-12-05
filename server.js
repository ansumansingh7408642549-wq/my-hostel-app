/* ==========================================================================
   ANIL LODGE / HOSTEL MANAGEMENT SYSTEM - MULTI-DEVICE SERVER (server.js)
   Zero-dependency Node.js backend + shared JSON file database (database.json)
   Works on Local PC / Hostel Wi-Fi / Render / Railway / VPS / Any Node Host
   ========================================================================== */

const http = require("http");
const fs = require("fs");
const path = require("path");
const os = require("os");

const PORT = parseInt(process.env.PORT || "3000", 10);
const ROOT_DIR = __dirname;
const DATA_DIR = process.env.DATA_DIR ? path.resolve(process.env.DATA_DIR) : ROOT_DIR;
const DB_FILE = process.env.DB_FILE ? path.resolve(process.env.DB_FILE) : path.join(DATA_DIR, "database.json");

if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
}

const MIME_TYPES = {
    ".html": "text/html; charset=utf-8",
    ".css": "text/css; charset=utf-8",
    ".js": "application/javascript; charset=utf-8",
    ".json": "application/json; charset=utf-8",
    ".png": "image/png",
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".gif": "image/gif",
    ".svg": "image/svg+xml",
    ".ico": "image/x-icon",
    ".webp": "image/webp"
};

function readDatabase() {
    try {
        if (!fs.existsSync(DB_FILE)) {
            return null;
        }
        const raw = fs.readFileSync(DB_FILE, "utf8");
        if (!raw || !raw.trim()) return null;
        return JSON.parse(raw);
    } catch (err) {
        console.error("Failed to read database.json:", err);
        return null;
    }
}

function writeDatabase(data) {
    try {
        const payload = {
            ...data,
            _meta: {
                updatedAt: new Date().toISOString(),
                storage: "server-json"
            }
        };
        const jsonText = JSON.stringify(payload, null, 2);
        const tmpFile = DB_FILE + ".tmp";
        try {
            fs.writeFileSync(tmpFile, jsonText, "utf8");
            fs.renameSync(tmpFile, DB_FILE);
        } catch (renameErr) {
            fs.writeFileSync(DB_FILE, jsonText, "utf8");
            if (fs.existsSync(tmpFile)) {
                try { fs.unlinkSync(tmpFile); } catch (e) {}
            }
        }
        return payload._meta.updatedAt;
    } catch (err) {
        console.error("Failed to write database.json:", err);
        throw err;
    }
}

function sendJson(res, statusCode, obj) {
    const body = JSON.stringify(obj);
    res.writeHead(statusCode, {
        "Content-Type": "application/json; charset=utf-8",
        "Cache-Control": "no-store",
        "Access-Control-Allow-Origin": "*",
        "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
        "Access-Control-Allow-Headers": "Content-Type"
    });
    res.end(body);
}

function parseBody(req, maxBytes = 25 * 1024 * 1024) {
    return new Promise((resolve, reject) => {
        let size = 0;
        const chunks = [];
        req.on("data", (chunk) => {
            size += chunk.length;
            if (size > maxBytes) {
                reject(new Error("Payload too large"));
                req.destroy();
                return;
            }
            chunks.push(chunk);
        });
        req.on("end", () => {
            try {
                const text = Buffer.concat(chunks).toString("utf8");
                resolve(text ? JSON.parse(text) : {});
            } catch (err) {
                reject(new Error("Invalid JSON body"));
            }
        });
        req.on("error", reject);
    });
}

function getLanIpAddresses() {
    const interfaces = os.networkInterfaces();
    const addresses = [];
    for (const name of Object.keys(interfaces)) {
        for (const iface of interfaces[name]) {
            if (iface.family === "IPv4" && !iface.internal) {
                addresses.push(iface.address);
            }
        }
    }
    return addresses;
}

const server = http.createServer(async (req, res) => {
    const reqUrl = new URL(req.url, `http://${req.headers.host || "localhost"}`);
    const pathname = reqUrl.pathname;

    if (req.method === "OPTIONS") {
        res.writeHead(204, {
            "Access-Control-Allow-Origin": "*",
            "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
            "Access-Control-Allow-Headers": "Content-Type"
        });
        res.end();
        return;
    }

    // --- API Routes ---
    if (pathname === "/api/health" && req.method === "GET") {
        const db = readDatabase();
        return sendJson(res, 200, {
            ok: true,
            mode: "server",
            hasDatabase: Boolean(db),
            updatedAt: db && db._meta ? db._meta.updatedAt : null,
            hostelName: db && db.admin ? db.admin.hostelName : null
        });
    }

    if (pathname === "/api/state" && req.method === "GET") {
        const db = readDatabase();
        return sendJson(res, 200, {
            ok: true,
            exists: Boolean(db),
            state: db
        });
    }

    if (pathname === "/api/state" && req.method === "POST") {
        try {
            const incoming = await parseBody(req);
            if (!incoming || !incoming.rooms || !incoming.admin) {
                return sendJson(res, 400, { ok: false, error: "Invalid state payload" });
            }
            const updatedAt = writeDatabase(incoming);
            return sendJson(res, 200, { ok: true, updatedAt });
        } catch (err) {
            return sendJson(res, 400, { ok: false, error: err.message });
        }
    }

    if (pathname === "/api/tenant/complaint" && req.method === "POST") {
        try {
            const { roomNo, tenantId, tenantName, type, text } = await parseBody(req, 1024 * 1024);
            const db = readDatabase();
            if (!db) {
                return sendJson(res, 404, { ok: false, error: "Database not initialized yet" });
            }
            if (!db.logs) db.logs = [];
            if (!db.complaints) db.complaints = [];

            const timeStr = new Date().toLocaleString("hi-IN");
            const logText = `कमरा ${roomNo || "--"} (${tenantName || "किराएदार"}) से शिकायत/अनुरोध: [${type || "Other"}] ${text || ""}`;
            db.logs.unshift({ text: logText, time: timeStr });
            if (db.logs.length > 50) db.logs.pop();

            db.complaints.unshift({
                id: "C-" + Date.now(),
                roomNo,
                tenantId,
                tenantName,
                type,
                text,
                status: "pending",
                createdAt: new Date().toISOString()
            });
            if (db.complaints.length > 100) db.complaints.pop();

            const updatedAt = writeDatabase(db);
            return sendJson(res, 200, { ok: true, updatedAt });
        } catch (err) {
            return sendJson(res, 400, { ok: false, error: err.message });
        }
    }

    if (pathname === "/api/tenant/password" && req.method === "POST") {
        try {
            const { tenantId, newPassword } = await parseBody(req, 1024 * 64);
            const db = readDatabase();
            if (!db || !db.tenants || !db.tenants[tenantId]) {
                return sendJson(res, 404, { ok: false, error: "Tenant not found" });
            }
            db.tenants[tenantId].password = String(newPassword).trim();
            if (!db.logs) db.logs = [];
            db.logs.unshift({
                text: `किराएदार (${db.tenants[tenantId].name}) ने अपना पासवर्ड अपडेट किया।`,
                time: new Date().toLocaleString("hi-IN")
            });
            if (db.logs.length > 50) db.logs.pop();

            const updatedAt = writeDatabase(db);
            return sendJson(res, 200, { ok: true, updatedAt });
        } catch (err) {
            return sendJson(res, 400, { ok: false, error: err.message });
        }
    }

    // --- Static File Serving ---
    let filePath = pathname === "/" ? "/index.html" : pathname;
    // Prevent directory traversal & never serve backend/database/config files via static GET
    const safeRelPath = path.normalize(filePath).replace(/^(\.\.[/\\])+/, "");
    const lowerRel = safeRelPath.toLowerCase();
    if (
        lowerRel.includes("database.json") ||
        lowerRel.includes("server.js") ||
        lowerRel.includes("package.json") ||
        lowerRel.endsWith(".bat") ||
        lowerRel.endsWith(".md") ||
        lowerRel.includes(".env") ||
        lowerRel.includes(".git")
    ) {
        res.writeHead(403, { "Content-Type": "text/plain; charset=utf-8" });
        res.end("Forbidden");
        return;
    }

    const fullPath = path.join(ROOT_DIR, safeRelPath);
    if (!fullPath.startsWith(ROOT_DIR)) {
        res.writeHead(403, { "Content-Type": "text/plain; charset=utf-8" });
        res.end("Forbidden");
        return;
    }

    fs.stat(fullPath, (err, stats) => {
        if (err || !stats.isFile()) {
            res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
            res.end("404 Not Found");
            return;
        }
        const ext = path.extname(fullPath).toLowerCase();
        const contentType = MIME_TYPES[ext] || "application/octet-stream";
        res.writeHead(200, { "Content-Type": contentType });
        fs.createReadStream(fullPath).pipe(res);
    });
});

server.listen(PORT, "0.0.0.0", () => {
    const ips = getLanIpAddresses();
    console.log("================================================================");
    console.log("  HOSTEL MANAGEMENT SERVER RUNNING (Multi-Device Mode)");
    console.log("================================================================");
    console.log(`  Local PC Access   : http://localhost:${PORT}`);
    ips.forEach((ip) => {
        console.log(`  Wi-Fi / Mobile URL: http://${ip}:${PORT}`);
    });
    console.log(`  Database File     : ${DB_FILE}`);
    console.log("================================================================");
    console.log("  Share the Wi-Fi / Mobile URL with Tenants on the same network,");
    console.log("  or deploy this folder to Render / Railway / VPS for Internet.");
    console.log("================================================================");
});
