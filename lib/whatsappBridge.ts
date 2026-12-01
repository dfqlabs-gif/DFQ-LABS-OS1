import * as QRCode from "qrcode";
import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";
import type { Pool } from "pg";
import { normalizePhone } from "./phone.js";

export type WhatsAppInbound = {
  messageId: string;
  remoteJid: string;
  phone: string;
  text: string;
  receivedAt: string;
  pushName?: string;
  historical?: boolean;
};

export type WhatsAppBridgeStatus = {
  enabled: boolean;
  status: string;
  connectedPhone: string | null;
  lastError: string | null;
  lastConnectedAt: string | null;
  qrDataUrl: string | null;
  encryptionConfigured: boolean;
};

type InboundHandler = (message: WhatsAppInbound) => Promise<void>;

// The server bundle is emitted as CommonJS while Baileys ships ESM builds.
// Load it dynamically and normalize both legacy and newer export shapes.
let baileysModulePromise: Promise<any> | null = null;
async function getBaileysModule(): Promise<{ makeWASocket: (...args: any[]) => any; DisconnectReason: any; initAuthCreds: () => any }> {
  if (!baileysModulePromise) {
    baileysModulePromise = import("@whiskeysockets/baileys").then((loaded: any) => {
      const namespace = loaded?.default && typeof loaded.default === "object"
        ? { ...loaded.default, ...loaded }
        : loaded;
      const socketFactory = typeof namespace?.default === "function"
        ? namespace.default
        : typeof namespace?.makeWASocket === "function"
          ? namespace.makeWASocket
          : typeof loaded?.default?.default === "function"
            ? loaded.default.default
            : null;
      if (!socketFactory || typeof namespace?.initAuthCreds !== "function" || !namespace?.DisconnectReason) {
        throw new Error("Baileys module exports are incompatible. Expected makeWASocket, initAuthCreds and DisconnectReason.");
      }
      return { makeWASocket: socketFactory, initAuthCreds: namespace.initAuthCreds, DisconnectReason: namespace.DisconnectReason };
    }).catch(error => {
      baileysModulePromise = null;
      throw error;
    });
  }
  return baileysModulePromise;
}

function encryptionKey(): Buffer {
  const secret = process.env.WHATSAPP_SESSION_ENCRYPTION_KEY || "";
  if (secret.length < 32) throw new Error("WHATSAPP_SESSION_ENCRYPTION_KEY must be configured with at least 32 characters.");
  return createHash("sha256").update(secret, "utf8").digest();
}

function serialize(value: unknown): string {
  return JSON.stringify(value);
}

function deserialize<T>(value: string): T {
  return JSON.parse(value, (_key, item) => {
    if (item && item.type === "Buffer" && Array.isArray(item.data)) return Buffer.from(item.data);
    return item;
  }) as T;
}

function encrypt(value: unknown) {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", encryptionKey(), iv);
  const ciphertext = Buffer.concat([cipher.update(serialize(value), "utf8"), cipher.final()]);
  return { ciphertext: ciphertext.toString("base64"), iv: iv.toString("base64"), authTag: cipher.getAuthTag().toString("base64") };
}

function decrypt<T>(row: { ciphertext: string; iv: string; auth_tag: string }): T {
  const decipher = createDecipheriv("aes-256-gcm", encryptionKey(), Buffer.from(row.iv, "base64"));
  decipher.setAuthTag(Buffer.from(row.auth_tag, "base64"));
  const plaintext = Buffer.concat([decipher.update(Buffer.from(row.ciphertext, "base64")), decipher.final()]).toString("utf8");
  return deserialize<T>(plaintext);
}

function extractText(message: any): string {
  const content = message?.message || {};
  return String(
    content.conversation ||
    content.extendedTextMessage?.text ||
    content.imageMessage?.caption ||
    content.videoMessage?.caption ||
    content.documentMessage?.caption ||
    content.buttonsResponseMessage?.selectedDisplayText ||
    content.listResponseMessage?.title ||
    content.templateButtonReplyMessage?.selectedDisplayText ||
    ""
  ).trim();
}

export function reconnectBackoffMs(attempt: number, jitterMs = 0): number {
  const safeAttempt = Math.max(1, Math.floor(Number(attempt) || 1));
  const baseDelay = Math.min(60_000, 5_000 * (2 ** Math.min(safeAttempt - 1, 4)));
  return baseDelay + Math.max(0, Math.min(1_499, Math.floor(jitterMs)));
}

/** Extract the live WhatsApp Web client revision from web.whatsapp.com/sw.js. */
export function parseWhatsAppClientRevision(script: string): [number, number, number] | null {
  const match = String(script || "").match(/["']?client_revision["']?\s*:\s*(\d+)/i);
  const revision = Number(match?.[1] || 0);
  return Number.isSafeInteger(revision) && revision > 0 ? [2, 3000, revision] : null;
}

async function resolveWhatsAppWebVersion(): Promise<[number, number, number] | undefined> {
  try {
    const response = await fetch("https://web.whatsapp.com/sw.js", {
      method: "GET",
      headers: {
        "sec-fetch-site": "none",
        "user-agent": "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
      },
      signal: AbortSignal.timeout(10_000),
    });
    if (!response.ok) throw new Error("WhatsApp Web returned HTTP " + response.status);
    const revision = parseWhatsAppClientRevision(await response.text());
    if (!revision) throw new Error("WhatsApp Web client revision was not present in sw.js");
    console.info("WhatsApp Web client revision negotiated:", revision.join("."));
    return revision;
  } catch (error: any) {
    console.warn("Could not negotiate the latest WhatsApp Web revision; using Baileys default:", String(error?.message || error).slice(0, 180));
    return undefined;
  }
}

export function createWhatsAppBridge(db: Pool, onInbound: InboundHandler) {
  let socket: any = null;
  let qrDataUrl: string | null = null;
  let lockClient: any = null;
  let manualStop = false;
  let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  let reconnectAttempts = 0;
  let connectionOpen = false;
  let stableConnectionTimer: ReturnType<typeof setTimeout> | null = null;
  let stableConnectionTimer: ReturnType<typeof setTimeout> | null = null;

  const updateSettings = async (patch: Record<string, unknown>) => {
    const fields = Object.keys(patch);
    if (!fields.length) return;
    const sets = fields.map((field, index) => `${field} = $${index + 1}`).join(", ");
    await db.query(`UPDATE agent_whatsapp_settings SET ${sets}, updated_at=NOW() WHERE id=1`, fields.map(field => patch[field]));
  };

  const clearAuthState = async () => {
    await db.query("DELETE FROM agent_whatsapp_auth_state");
  };

  const saveEncrypted = async (stateKey: string, value: unknown) => {
    const encrypted = encrypt(value);
    await db.query(`
      INSERT INTO agent_whatsapp_auth_state (state_key, ciphertext, iv, auth_tag, updated_at)
      VALUES ($1,$2,$3,$4,NOW())
      ON CONFLICT (state_key) DO UPDATE SET ciphertext=EXCLUDED.ciphertext, iv=EXCLUDED.iv, auth_tag=EXCLUDED.auth_tag, updated_at=NOW()
    `, [stateKey, encrypted.ciphertext, encrypted.iv, encrypted.authTag]);
  };

  const loadAuthState = async () => {
    const { initAuthCreds } = await getBaileysModule();
    const readRows = async () => db.query(
      "SELECT state_key, ciphertext, iv, auth_tag FROM agent_whatsapp_auth_state ORDER BY state_key"
    );
    let rows = (await readRows()).rows;
    let decrypted = new Map<string, unknown>();
    try {
      for (const row of rows) decrypted.set(row.state_key, decrypt(row));
    } catch (error: any) {
      // Staging credentials are disposable test state. If the staging key was
      // rotated or an earlier test left ciphertext from another key, discard
      // only the WhatsApp auth rows and require a fresh QR pairing. Never do
      // this automatically in production, where credentials may be valuable.
      if (process.env.OS1_STAGING_SAFE_MODE !== "true") throw error;
      console.warn("Staging WhatsApp auth ciphertext could not be authenticated; clearing only staging WhatsApp auth state for fresh pairing.");
      await clearAuthState();
      rows = [];
      decrypted = new Map<string, unknown>();
    }
    const creds = decrypted.has("creds") ? decrypted.get("creds") : initAuthCreds();
    const keys = {
      get: async (type: string, ids: string[]) => {
        if (!ids.length) return {};
        const values: Record<string, unknown> = {};
        for (const id of ids) {
          const stateKey = `${type}:${id}`;
          if (decrypted.has(stateKey)) values[id] = decrypted.get(stateKey);
        }
        return values;
      },
      set: async (data: Record<string, Record<string, unknown>>) => {
        for (const [type, entries] of Object.entries(data)) {
          for (const [id, value] of Object.entries(entries || {})) {
            const stateKey = `${type}:${id}`;
            if (value === null || value === undefined) {
              await db.query("DELETE FROM agent_whatsapp_auth_state WHERE state_key=$1", [stateKey]);
              decrypted.delete(stateKey);
            } else {
              await saveEncrypted(stateKey, value);
              decrypted.set(stateKey, value);
            }
          }
        }
      },
    };
    return { state: { creds, keys } as any, saveCreds: () => saveEncrypted("creds", creds) };
  };

  const releaseLock = async () => {
    if (!lockClient) return;
    await lockClient.query("SELECT pg_advisory_unlock(hashtext($1))", ["dfqlabs-os1-whatsapp-bridge"]).catch(() => {});
    lockClient.release();
    lockClient = null;
  };

  const scheduleReconnect = () => {
    if (manualStop || reconnectTimer) return;
    reconnectAttempts += 1;
    const delay = reconnectBackoffMs(reconnectAttempts, Math.floor(Math.random() * 1_500));
    reconnectTimer = setTimeout(() => {
      reconnectTimer = null;
      startSocket().catch(async error => {
        const reason = String(error?.message || "WhatsApp reconnect failed").slice(0, 400);
        console.error("WhatsApp reconnect attempt failed:", JSON.stringify({ attempt: reconnectAttempts, delayMs: delay, reason }));
        await updateSettings({ status: "error", last_error: reason }).catch(() => {});
        scheduleReconnect();
      });
    }, delay);
    reconnectTimer.unref?.();
  };

  const handleInbound = async (raw: any) => {
    try {
      if (raw?.key?.fromMe) return;
      const originalJid = String(raw?.key?.remoteJid || "");
      const alternateJid = String(raw?.key?.remoteJidAlt || raw?.key?.participantAlt || "");
      if (!originalJid || originalJid.endsWith("@g.us") || originalJid === "status@broadcast") return;
      // WhatsApp increasingly exposes privacy-preserving @lid identifiers.
      // Prefer Baileys' paired phone JID when it supplies one; never interpret
      // the opaque LID digits as a telephone number.
      const remoteJid = originalJid.endsWith("@s.whatsapp.net")
        ? originalJid
        : alternateJid.endsWith("@s.whatsapp.net") ? alternateJid : originalJid;
      const hasPhoneJid = remoteJid.endsWith("@s.whatsapp.net");
      const text = extractText(raw);
      if (!text) return;
      // A privacy-preserving LID is a sender identity, not a phone number.
      // Persist it for founder review instead of silently dropping the message.
      // It is deliberately not eligible for automated replies until a phone
      // identity can be safely resolved and matched to a CRM record.
      const rawDigits = hasPhoneJid ? remoteJid.split("@")[0].split(":")[0].replace(/\D/g, "") : "";
      const normalized = hasPhoneJid ? normalizePhone("+" + rawDigits) : { valid: false, digits: "" };
      if (hasPhoneJid && !normalized.valid) return;
      const messageId = String(raw?.key?.id || randomBytes(12).toString("hex"));
      const seconds = Number(raw?.messageTimestamp?.toString?.() || raw?.messageTimestamp || 0);
      const receivedAt = new Date(seconds > 0 ? seconds * 1000 : Date.now()).toISOString();
      const inserted = await db.query(`
        INSERT INTO agent_whatsapp_events (id, remote_jid, phone, message_text, received_at, metadata)
        VALUES ($1,$2,$3,$4,$5::timestamptz,$6::jsonb)
        ON CONFLICT (id) DO NOTHING RETURNING id
      `, [messageId, remoteJid, normalized.digits, text, receivedAt, JSON.stringify({ pushName: raw?.pushName || null, messageType: Object.keys(raw?.message || {})[0] || "unknown", originalRemoteJid: originalJid, usedAlternateJid: remoteJid !== originalJid, senderIdentityResolved: hasPhoneJid })]);
      if (!inserted.rowCount) return;
      await onInbound({
        messageId, remoteJid, phone: normalized.digits, text, receivedAt,
        pushName: typeof raw?.pushName === "string" ? raw.pushName : undefined,
      });
    } catch (error: any) {
      console.error("WhatsApp inbound processing failed:", String(error?.message || error).slice(0, 300));
    }
  };

  async function startSocket() {
    if (socket) return;
    encryptionKey();
    manualStop = false;
    try {
    if (!lockClient) {
      lockClient = await db.connect();
      const lock = await lockClient.query("SELECT pg_try_advisory_lock(hashtext($1)) AS locked", ["dfqlabs-os1-whatsapp-bridge"]);
      if (!lock.rows[0]?.locked) {
        lockClient.release();
        lockClient = null;
        throw new Error("WhatsApp bridge is already active on another OS1 instance.");
      }
    }
    connectionOpen = false;
    await updateSettings({ enabled: true, status: "connecting", last_error: null });
    const auth = await loadAuthState();
    const { makeWASocket, DisconnectReason } = await getBaileysModule();
    const negotiatedVersion = await resolveWhatsAppWebVersion();
    const nextSocket = makeWASocket({
      ...(negotiatedVersion ? { version: negotiatedVersion } : {}),
      auth: auth.state,
      printQRInTerminal: false,
      syncFullHistory: false,
      markOnlineOnConnect: false,
    });
    socket = nextSocket;
    nextSocket.ev.on("creds.update", () => {
      auth.saveCreds().catch(error => console.error("WhatsApp encrypted credential save failed:", String(error?.message || error).slice(0, 200)));
    });
    nextSocket.ev.on("connection.update", (update: any) => {
      void (async () => {
        if (update.qr) {
          qrDataUrl = await QRCode.toDataURL(update.qr, { width: 280, margin: 1, errorCorrectionLevel: "M" });
          await updateSettings({ status: "qr_required", last_error: null });
        }
        if (update.connection === "open") {
          connectionOpen = true;
          // A short-lived open event is not a healthy session. Only reset
          // exponential backoff after the socket remains open for 60 seconds.
          if (stableConnectionTimer) clearTimeout(stableConnectionTimer);
          stableConnectionTimer = setTimeout(() => {
            if (socket === nextSocket && connectionOpen) reconnectAttempts = 0;
            stableConnectionTimer = null;
          }, 60_000);
          stableConnectionTimer.unref?.();
          qrDataUrl = null;
          const connectedPhone = String(nextSocket.user?.id || "").split(":")[0].split("@")[0] || null;
          await updateSettings({ enabled: true, status: "connected", connected_phone: connectedPhone, last_error: null, last_connected_at: new Date().toISOString() });
        }
        if (update.connection === "close") {
          connectionOpen = false;
          if (stableConnectionTimer) { clearTimeout(stableConnectionTimer); stableConnectionTimer = null; }
          socket = null;
          qrDataUrl = null;
          if (manualStop) return;
          const code = update.lastDisconnect?.error?.output?.statusCode;
          const closeMessage = String(update.lastDisconnect?.error?.message || update.lastDisconnect?.error || "unknown close reason").slice(0, 300);
          console.error("WhatsApp socket closed:", JSON.stringify({ code: code || null, closeMessage, reconnectAttempt: reconnectAttempts + 1 }));
          if (code === DisconnectReason.loggedOut) {
            await clearAuthState();
            await updateSettings({ enabled: false, status: "needs_qr", connected_phone: null, last_error: "WhatsApp session was logged out. Scan a new QR code." });
            await releaseLock();
          } else if (code === 405) {
            // 405 is a protocol/client-payload rejection, not a transient
            // network outage. Retrying the same encrypted companion session
            // creates an endless reconnect loop. The Baileys install patch
            // advertises the supported MACOS companion platform; require a
            // fresh QR pairing instead of retrying stale credentials forever.
            await clearAuthState();
            await updateSettings({
              enabled: false,
              status: "needs_qr",
              connected_phone: null,
              last_error: "WhatsApp rejected the companion session (405). The protocol compatibility patch is active; reconnect and scan a fresh QR code.",
            });
            reconnectAttempts = 0;
            await releaseLock();
          } else {
            await updateSettings({ status: "reconnecting", last_error: code ? `WhatsApp connection closed (${code})` : "WhatsApp connection closed; reconnecting." });
            scheduleReconnect();
          }
        }
      })().catch(error => console.error("WhatsApp connection state update failed:", String(error?.message || error).slice(0, 200)));
    });
    nextSocket.ev.on("messages.upsert", (event: any) => {
      if (event?.type !== "notify") return;
      for (const message of event.messages || []) void handleInbound(message);
    });
    } catch (error) {
      const current = socket;
      socket = null;
      if (current) current.end(error as Error);
      await releaseLock();
      throw error;
    }
  }

  return {
    async connect() {
      await updateSettings({ enabled: true, status: "connecting", last_error: null });
      try {
        await startSocket();
        return this.status();
      } catch (error: any) {
        await updateSettings({ enabled: false, status: "error", last_error: String(error?.message || "WhatsApp connection failed").slice(0, 500) });
        throw error;
      }
    },
    async disconnect() {
      manualStop = true;
      if (reconnectTimer) { clearTimeout(reconnectTimer); reconnectTimer = null; }
      const current = socket;
      socket = null;
      connectionOpen = false;
      if (stableConnectionTimer) { clearTimeout(stableConnectionTimer); stableConnectionTimer = null; }
      reconnectAttempts = 0;
      qrDataUrl = null;
      if (current) current.end(undefined);
      await updateSettings({ enabled: false, status: "disconnected", connected_phone: null, last_error: null });
      await releaseLock();
      return this.status();
    },
    async status(): Promise<WhatsAppBridgeStatus> {
      const result = await db.query("SELECT enabled, status, connected_phone, last_error, last_connected_at FROM agent_whatsapp_settings WHERE id=1");
      const row = result.rows[0] || {};
      const liveSocketConnected = connectionOpen && Boolean(socket?.user);
      return {
        enabled: Boolean(row.enabled),
        // The persisted DB status can outlive a process restart. Never tell the
        // dispatcher that WhatsApp is connected unless this process owns a live socket.
        status: liveSocketConnected ? "connected" : (row.status === "connected" ? "reconnecting" : (row.status || "disconnected")),
        connectedPhone: liveSocketConnected ? (String(socket?.user?.id || "").split(":")[0].split("@")[0] || row.connected_phone || null) : null,
        lastError: row.last_error || null,
        lastConnectedAt: row.last_connected_at || null,
        qrDataUrl,
        encryptionConfigured: (process.env.WHATSAPP_SESSION_ENCRYPTION_KEY || "").length >= 32,
      };
    },
    async sendText(phone: string, text: string) {
      if (!connectionOpen || !socket || !socket.user) throw new Error("WhatsApp is not connected.");
      const normalized = normalizePhone(phone);
      if (!normalized.valid) throw new Error(normalized.error || "Invalid WhatsApp number.");
      const jid = `${normalized.digits}@s.whatsapp.net`;
      const result = await socket.sendMessage(jid, { text });
      return { messageId: result?.key?.id || null, remoteJid: jid };
    },
    async initialize() {
      const status = await this.status();
      if (status.enabled && !status.encryptionConfigured) {
        await updateSettings({ status: "encryption_key_missing", last_error: "Set WHATSAPP_SESSION_ENCRYPTION_KEY to restore the encrypted WhatsApp session." });
      } else if (status.enabled) {
        await startSocket().catch(async error => {
          await updateSettings({ status: "error", last_error: String(error?.message || "WhatsApp startup failed").slice(0, 500) }).catch(() => {});
        });
      }
    },
  };
}
