import React, { useState, useEffect, useRef, useCallback } from "react";

/* ---------------------------------------------------------------
   TikTok Daily Upload Control Board
   Single-purpose execution dashboard: format -> account -> time -> posted
--------------------------------------------------------------- */

const STORAGE_KEY = "upload-board-state-v1";

/* Failsafe storage adapter (uses window.storage if present, falls back to localStorage) */
const storageAdapter = {
  async get(key, shared) {
    if (window.storage && typeof window.storage.get === "function") {
      return await window.storage.get(key, shared);
    }
    const val = localStorage.getItem(key);
    return val ? { value: val } : null;
  },
  async set(key, value, shared) {
    if (window.storage && typeof window.storage.set === "function") {
      return await window.storage.set(key, value, shared);
    }
    localStorage.setItem(key, value);
    return true;
  }
};

const PALETTE = [
  { name: "amber",    bg: "#3A2E14", edge: "#FFC94A", text: "#FFE3A3" },
  { name: "coral",    bg: "#3A1E1A", edge: "#FF8B6A", text: "#FFC3B0" },
  { name: "mint",     bg: "#123329", edge: "#4FE3B0", text: "#A6F3D9" },
  { name: "sky",      bg: "#132A3A", edge: "#5EC8FF", text: "#B7E4FF" },
  { name: "lavender", bg: "#241A3A", edge: "#B79CFF", text: "#DBCCFF" },
  { name: "rose",     bg: "#3A1730", edge: "#FF7AB6", text: "#FFC1DE" },
  { name: "lime",     bg: "#233314", edge: "#B7F26A", text: "#E1F7B0" },
  { name: "sun",      bg: "#3A2A0E", edge: "#FFB03A", text: "#FFD79A" },
];

const INITIAL_FORMATS = [
  { id: "fmt-storytime",     name: "Storytime Hook",     color: 0 },
  { id: "fmt-pov",           name: "POV Scenario",       color: 1 },
  { id: "fmt-quicktips",     name: "Quick Tips",         color: 2 },
  { id: "fmt-beforeafter",   name: "Before / After",     color: 3 },
  { id: "fmt-controversial", name: "Controversial Take", color: 4 },
  { id: "fmt-street",        name: "Street Interview",   color: 5 },
  { id: "fmt-reaction",      name: "Reaction",           color: 6 },
  { id: "fmt-listicle",      name: "Listicle",           color: 7 },
];

const INITIAL_ACCOUNTS = [
  { id: "acc-1", name: "night.vibes",   handle: "@night.vibes",   assignedFormatId: "fmt-storytime",   postTime: "19:00", posted: false, postedAt: null },
  { id: "acc-2", name: "ocean.dreams",  handle: "@ocean.dreams",  assignedFormatId: "fmt-pov",         postTime: "18:30", posted: true,  postedAt: "18:24" },
  { id: "acc-3", name: "dailybrew",     handle: "@dailybrew",     assignedFormatId: "fmt-quicktips",   postTime: "20:00", posted: false, postedAt: null },
  { id: "acc-4", name: "catcorner",     handle: "@catcorner",     assignedFormatId: "fmt-beforeafter", postTime: "19:30", posted: false, postedAt: null },
];

function pad(n) { return String(n).padStart(2, "0"); }

function to12h(hhmm) {
  if (!hhmm) return "";
  const [h, m] = hhmm.split(":").map(Number);
  const period = h >= 12 ? "PM" : "AM";
  let h12 = h % 12;
  if (h12 === 0) h12 = 12;
  return `${h12}:${pad(m)} ${period}`;
}

function targetDateFromTime(hhmm) {
  const [h, m] = hhmm.split(":").map(Number);
  const d = new Date();
  d.setHours(h, m, 0, 0);
  return d;
}

function formatCountdown(diffMs) {
  const overdue = diffMs < 0;
  const abs = Math.abs(diffMs);
  const totalSec = Math.floor(abs / 1000);
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  let core;
  if (h > 0) core = `${h}h ${pad(m)}m ${pad(s)}s`;
  else core = `${m}m ${pad(s)}s`;
  return { text: overdue ? `${core} overdue` : `${core} remaining`, overdue };
}

function todayLabel() {
  return new Date().toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric" });
}

let uid = 0;
function nextId(prefix) { uid += 1; return `${prefix}-${Date.now()}-${uid}`; }

/* ---------------------------- Toasts ---------------------------- */

function ToastStack({ toasts, onDismiss }) {
  return (
    <div className="toast-stack">
      {toasts.map((t) => (
        <div key={t.id} className={`toast toast-${t.kind || "default"}`} onClick={() => onDismiss(t.id)}>
          {t.message}
        </div>
      ))}
    </div>
  );
}

/* ---------------------------- Sticky Note ---------------------------- */

function StickyNote({ format, source, accountId, onDragStartSticky, onDragEndSticky,
  onSelect, selected, onRename, onDelete, compact, onQuickRemove }) {
  const [menuOpen, setMenuOpen] = useState(false);
  const c = PALETTE[format.color % PALETTE.length];
  const rotation = ((format.id.length * 7) % 5) - 2;

  return (
    <div
      className={`sticky ${selected ? "sticky-selected" : ""} ${compact ? "sticky-compact" : ""}`}
      style={{
        "--sticky-bg": c.bg,
        "--sticky-edge": c.edge,
        "--sticky-text": c.text,
        "--sticky-rot": `${rotation}deg`,
      }}
      draggable
      onDragStart={(e) => {
        e.dataTransfer.setData("text/plain", format.id);
        onDragStartSticky(format.id, source, accountId);
      }}
      onDragEnd={onDragEndSticky}
      onClick={(e) => { e.stopPropagation(); onSelect(format.id); }}
    >
      <div className="sticky-pin" />
      <div className="sticky-label">{format.name}</div>
      <button
        className="sticky-menu-btn"
        onClick={(e) => { e.stopPropagation(); setMenuOpen((v) => !v); }}
        aria-label="Format options"
      >
        &#8942;
      </button>
      {menuOpen && (
        <div className="sticky-menu" onClick={(e) => e.stopPropagation()}>
          <button onClick={() => { setMenuOpen(false); onRename(format.id, format.name); }}>Edit</button>
          <button className="danger" onClick={() => { setMenuOpen(false); onDelete(format.id); }}>Delete</button>
        </div>
      )}
      {onQuickRemove && (
        <button className="sticky-remove" onClick={(e) => { e.stopPropagation(); onQuickRemove(); }} title="Return to inventory">
          &times;
        </button>
      )}
    </div>
  );
}

/* ---------------------------- Account Card ---------------------------- */

function AccountCard({ account, format, tick, onDropAccount, dragHandlers, onDragOverValid, dragActive,
  onSelectSticky, selectedSticky, onAssignBySelect, onRename, onDelete, onQuickRemove,
  onTogglePosted, onChangeTime, onChangeName }) {
  const [isOver, setIsOver] = useState(false);
  const [editingTime, setEditingTime] = useState(false);
  const [editingName, setEditingName] = useState(false);
  const [nameDraft, setNameDraft] = useState(account.name);

  const target = targetDateFromTime(account.postTime);
  const diff = target.getTime() - Date.now();
  const { text, overdue } = formatCountdown(diff);

  const canDropSelected = selectedSticky && !account.posted;

  const saveName = () => {
    const trimmed = nameDraft.trim();
    if (trimmed) onChangeName(account.id, trimmed);
    else setNameDraft(account.name);
    setEditingName(false);
  };

  return (
    <div
      className={`account-card ${account.posted ? "account-posted" : ""} ${isOver ? "account-dragover" : ""}`}
      onDragOver={(e) => { if (onDragOverValid()) { e.preventDefault(); setIsOver(true); } }}
      onDragLeave={() => setIsOver(false)}
      onDrop={(e) => { e.preventDefault(); setIsOver(false); onDropAccount(account.id); }}
      onClick={() => { if (canDropSelected) onAssignBySelect(account.id); }}
    >
      <div className="account-header">
        <div className="account-id">
          {editingName ? (
            <input
              autoFocus
              className="name-input"
              value={nameDraft}
              onChange={(e) => setNameDraft(e.target.value)}
              onBlur={saveName}
              onKeyDown={(e) => {
                if (e.key === "Enter") saveName();
                if (e.key === "Escape") { setNameDraft(account.name); setEditingName(false); }
              }}
              onClick={(e) => e.stopPropagation()}
            />
          ) : (
            <button
              className="account-name account-name-edit"
              onClick={(e) => { e.stopPropagation(); setNameDraft(account.name); setEditingName(true); }}
              title="Click to edit account name"
            >
              {account.name}
            </button>
          )}
          <div className="account-handle">{account.handle}</div>
        </div>
      </div>

      <div className="account-format-zone">
        {format ? (
          <StickyNote
            format={format}
            source="account"
            accountId={account.id}
            onDragStartSticky={dragHandlers.dragStart}
            onDragEndSticky={dragHandlers.dragEnd}
            onSelect={onSelectSticky}
            selected={selectedSticky === format.id}
            onRename={onRename}
            onDelete={onDelete}
            onQuickRemove={() => onQuickRemove(account.id)}
          />
        ) : (
          <div className={`drop-empty ${dragActive || selectedSticky ? "drop-empty-hint" : ""}`}>
            <div className="drop-empty-title">No format assigned</div>
            <div className="drop-empty-sub">Drag a sticky here</div>
          </div>
        )}
      </div>

      <div className="account-meta-row">
        <div className="post-time-block">
          <div className="meta-label">Post time</div>
          {editingTime ? (
            <input
              type="time"
              autoFocus
              className="time-input"
              defaultValue={account.postTime}
              onBlur={(e) => { onChangeTime(account.id, e.target.value); setEditingTime(false); }}
              onKeyDown={(e) => {
                if (e.key === "Enter") { onChangeTime(account.id, e.target.value); setEditingTime(false); }
                if (e.key === "Escape") setEditingTime(false);
              }}
              onClick={(e) => e.stopPropagation()}
            />
          ) : (
            <button className="post-time-value" onClick={(e) => { e.stopPropagation(); setEditingTime(true); }}>
              {to12h(account.postTime)}
            </button>
          )}
        </div>

        <div className="countdown-block">
          <div className="meta-label">&nbsp;</div>
          {account.posted ? (
            <div className="countdown-posted">&#10003; Posted{account.postedAt ? ` at ${to12h(account.postedAt)}` : ""}</div>
          ) : (
            <div className={`countdown-value ${overdue ? "countdown-red" : "countdown-green"}`}>{text}</div>
          )}
        </div>
      </div>

      <label className="posted-check-row" onClick={(e) => e.stopPropagation()}>
        <input
          type="checkbox"
          checked={account.posted}
          onChange={() => onTogglePosted(account.id)}
        />
        <span className="checkbox-custom" />
        <span className="posted-check-label">Video Posted</span>
      </label>
    </div>
  );
}

/* ---------------------------- Modal ---------------------------- */

function Modal({ title, children, onClose }) {
  return (
    <div className="modal-overlay" onMouseDown={onClose}>
      <div className="modal-panel" onMouseDown={(e) => e.stopPropagation()}>
        <div className="modal-title">{title}</div>
        {children}
      </div>
    </div>
  );
}

/* ---------------------------- Main App ---------------------------- */

export default function TikTokUploadBoard() {
  const [formats, setFormats] = useState(INITIAL_FORMATS);
  const [accounts, setAccounts] = useState(INITIAL_ACCOUNTS);
  const [loaded, setLoaded] = useState(false);
  const [tick, setTick] = useState(0);
  const [toasts, setToasts] = useState([]);
  const [modal, setModal] = useState(null);
  const [inputVal, setInputVal] = useState("");
  const [selectedSticky, setSelectedSticky] = useState(null);
  const [syncPulse, setSyncPulse] = useState(false);
  const dragRef = useRef(null);
  const remoteJSON = useRef(null);
  const savingRef = useRef(false);

  /* load persisted shared state */
  useEffect(() => {
    (async () => {
      try {
        const res = await storageAdapter.get(STORAGE_KEY, true);
        if (res && res.value) {
          const parsed = JSON.parse(res.value);
          if (parsed.formats) setFormats(parsed.formats);
          if (parsed.accounts) setAccounts(parsed.accounts);
          remoteJSON.current = res.value;
        }
      } catch (err) {
        // keep default initial state
      } finally {
        setLoaded(true);
      }
    })();
  }, []);

  /* persist state on change */
  useEffect(() => {
    if (!loaded) return;
    const json = JSON.stringify({ formats, accounts });
    if (json === remoteJSON.current) return;
    (async () => {
      try {
        savingRef.current = true;
        await storageAdapter.set(STORAGE_KEY, json, true);
        remoteJSON.current = json;
      } catch (err) {
        // ignore errors
      } finally {
        savingRef.current = false;
      }
    })();
  }, [formats, accounts, loaded]);

  /* poll for sync changes */
  useEffect(() => {
    if (!loaded) return;
    const id = setInterval(async () => {
      if (savingRef.current) return;
      try {
        const res = await storageAdapter.get(STORAGE_KEY, true);
        if (res && res.value && res.value !== remoteJSON.current) {
          const parsed = JSON.parse(res.value);
          if (parsed.formats) setFormats(parsed.formats);
          if (parsed.accounts) setAccounts(parsed.accounts);
          remoteJSON.current = res.value;
          setSyncPulse(true);
          setTimeout(() => setSyncPulse(false), 700);
        }
      } catch (err) {
        // silent retry
      }
    }, 2500);
    return () => clearInterval(id);
  }, [loaded]);

  /* live countdown ticker */
  useEffect(() => {
    const id = setInterval(() => setTick((t) => t + 1), 1000);
    return () => clearInterval(id);
  }, []);

  const addToast = useCallback((message, kind = "default") => {
    const id = nextId("toast");
    setToasts((t) => [...t, { id, message, kind }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 3200);
  }, []);

  const dismissToast = (id) => setToasts((t) => t.filter((x) => x.id !== id));

  const formatById = (id) => formats.find((f) => f.id === id);
  const inventoryFormats = formats.filter((f) => !accounts.some((a) => a.assignedFormatId === f.id));
  const postedCount = accounts.filter((a) => a.posted).length;

  /* ---- actions ---- */

  const assignFormat = (formatId, targetAccountId) => {
    setAccounts((prev) =>
      prev.map((a) => {
        if (a.id === targetAccountId) return { ...a, assignedFormatId: formatId };
        if (a.assignedFormatId === formatId) return { ...a, assignedFormatId: null };
        return a;
      })
    );
    const acc = accounts.find((a) => a.id === targetAccountId);
    const fmt = formatById(formatId);
    if (acc && fmt) addToast(`${fmt.name} assigned to ${acc.handle}`, "success");
  };

  const unassignFromAccount = (accountId) => {
    setAccounts((prev) => prev.map((a) => (a.id === accountId ? { ...a, assignedFormatId: null } : a)));
  };

  const togglePosted = (accountId) => {
    setAccounts((prev) =>
      prev.map((a) => {
        if (a.id !== accountId) return a;
        if (a.posted) return { ...a, posted: false, postedAt: null };
        const now = new Date();
        const hhmm = `${pad(now.getHours())}:${pad(now.getMinutes())}`;
        return { ...a, posted: true, postedAt: hhmm };
      })
    );
  };

  const changeTime = (accountId, value) => {
    if (!value) return;
    setAccounts((prev) => prev.map((a) => (a.id === accountId ? { ...a, postTime: value } : a)));
  };

  const changeName = (accountId, name) => {
    setAccounts((prev) => prev.map((a) => (a.id === accountId ? { ...a, name } : a)));
  };

  const createFormat = (name) => {
    const trimmed = name.trim();
    if (!trimmed) return;
    const colorIndex = formats.length;
    setFormats((prev) => [...prev, { id: nextId("fmt"), name: trimmed, color: colorIndex }]);
    addToast(`"${trimmed}" added to inventory`, "success");
  };

  const renameFormat = (id, name) => {
    const trimmed = name.trim();
    if (!trimmed) return;
    setFormats((prev) => prev.map((f) => (f.id === id ? { ...f, name: trimmed } : f)));
    addToast("Format renamed", "success");
  };

  const deleteFormat = (id) => {
    const fmt = formatById(id);
    setFormats((prev) => prev.filter((f) => f.id !== id));
    setAccounts((prev) => prev.map((a) => (a.assignedFormatId === id ? { ...a, assignedFormatId: null } : a)));
    if (selectedSticky === id) setSelectedSticky(null);
    addToast(fmt ? `"${fmt.name}" deleted` : "Format deleted", "danger");
  };

  /* ---- drag handlers ---- */

  const dragStart = (formatId, source, accountId) => { dragRef.current = { formatId, source, accountId }; };
  const dragEnd = () => { dragRef.current = null; };

  const dropOnAccount = (accountId) => {
    const d = dragRef.current;
    if (!d) return;
    const target = accounts.find((a) => a.id === accountId);
    if (target && target.posted) { addToast("Uncheck Posted before changing the format", "danger"); dragRef.current = null; return; }
    assignFormat(d.formatId, accountId);
    dragRef.current = null;
  };

  const dropOnInventory = () => {
    const d = dragRef.current;
    if (!d) return;
    if (d.source === "account") unassignFromAccount(d.accountId);
    dragRef.current = null;
  };

  const handleSelectSticky = (formatId) => {
    setSelectedSticky((prev) => (prev === formatId ? null : formatId));
  };

  const handleAssignBySelect = (accountId) => {
    if (!selectedSticky) return;
    assignFormat(selectedSticky, accountId);
    setSelectedSticky(null);
  };

  const openCreate = () => { setInputVal(""); setModal({ type: "create" }); };
  const openRename = (id, current) => { setInputVal(current); setModal({ type: "rename", formatId: id }); };
  const openDelete = (id) => setModal({ type: "delete", formatId: id });
  const closeModal = () => setModal(null);

  const submitModal = () => {
    if (modal?.type === "create") createFormat(inputVal);
    if (modal?.type === "rename") renameFormat(modal.formatId, inputVal);
    closeModal();
  };

  return (
    <div className="board-root">
      <style>{CSS}</style>

      <header className="board-header">
        <div className="header-left">
          <div className="brand-mark">&#9835;</div>
          <div className="brand-name">TikTok Upload Board</div>
        </div>
        <div className="header-center">Today&rsquo;s Uploads</div>
        <div className="header-right">
          <span className={`sync-badge ${syncPulse ? "sync-badge-pulse" : ""}`}>
            <span className="sync-dot" /> Live &middot; shared board
          </span>
          <span className="header-date">{todayLabel()}</span>
        </div>
      </header>

      <section className="summary-strip">
        <div className="summary-count">
          <span className="summary-count-num">{postedCount}</span>
          <span className="summary-count-den">/ {accounts.length} Posted</span>
        </div>
        <div className="summary-dots">
          {accounts.map((a) => (
            <span key={a.id} className={`dot ${a.posted ? "dot-on" : "dot-off"}`} />
          ))}
        </div>
      </section>

      <main className="account-grid">
        {accounts.map((a) => (
          <AccountCard
            key={a.id}
            account={a}
            format={a.assignedFormatId ? formatById(a.assignedFormatId) : null}
            tick={tick}
            dragActive={!!dragRef.current}
            selectedSticky={selectedSticky}
            onDragOverValid={() => true}
            onDropAccount={dropOnAccount}
            dragHandlers={{ dragStart, dragEnd }}
            onSelectSticky={handleSelectSticky}
            onAssignBySelect={handleAssignBySelect}
            onRename={openRename}
            onDelete={openDelete}
            onQuickRemove={unassignFromAccount}
            onTogglePosted={togglePosted}
            onChangeTime={changeTime}
            onChangeName={changeName}
          />
        ))}
      </main>

      <section
        className={`inventory-dock ${selectedSticky ? "inventory-dock-hint" : ""}`}
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => { e.preventDefault(); dropOnInventory(); }}
      >
        <div className="inventory-header">
          <div className="inventory-title">FORMAT STICKIES</div>
          <button className="new-sticky-btn" onClick={openCreate}>+ New Sticky</button>
        </div>
        {inventoryFormats.length === 0 && formats.length === 0 ? (
          <div className="inventory-empty">
            <div className="inventory-empty-title">No formats yet</div>
            <button className="inventory-empty-cta" onClick={openCreate}>+ Create your first format</button>
          </div>
        ) : (
          <div className="inventory-row">
            {inventoryFormats.map((f) => (
              <StickyNote
                key={f.id}
                format={f}
                source="inventory"
                accountId={null}
                onDragStartSticky={dragStart}
                onDragEndSticky={dragEnd}
                onSelect={handleSelectSticky}
                selected={selectedSticky === f.id}
                onRename={openRename}
                onDelete={openDelete}
              />
            ))}
            {inventoryFormats.length === 0 && (
              <div className="inventory-all-assigned">All formats are assigned to an account.</div>
            )}
          </div>
        )}
      </section>

      {modal && (modal.type === "create" || modal.type === "rename") && (
        <Modal title={modal.type === "create" ? "New Sticky" : "Edit Format"} onClose={closeModal}>
          <div className="modal-field-label">Format Name</div>
          <input
            autoFocus
            className="modal-input"
            value={inputVal}
            onChange={(e) => setInputVal(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter") submitModal(); if (e.key === "Escape") closeModal(); }}
            placeholder="e.g. Day in the Life"
          />
          <div className="modal-actions">
            <button className="btn-ghost" onClick={closeModal}>Cancel</button>
            <button className="btn-primary" onClick={submitModal}>{modal.type === "create" ? "Create" : "Save"}</button>
          </div>
        </Modal>
      )}

      {modal && modal.type === "delete" && (
        <Modal title="Delete this format?" onClose={closeModal}>
          <div className="modal-confirm-text">
            &ldquo;{formatById(modal.formatId)?.name}&rdquo; will be removed from the inventory and from any account using it.
          </div>
          <div className="modal-actions">
            <button className="btn-ghost" onClick={closeModal}>Cancel</button>
            <button className="btn-danger" onClick={() => { deleteFormat(modal.formatId); closeModal(); }}>Delete</button>
          </div>
        </Modal>
      )}

      <ToastStack toasts={toasts} onDismiss={dismissToast} />
    </div>
  );
}

/* ---------------------------- Styles ---------------------------- */

const CSS = `
@import url('https://fonts.googleapis.com/css2?family=Space+Grotesk:wght@500;600;700&family=Inter:wght@400;500;600;700&family=JetBrains+Mono:wght@500;600;700&display=swap');

.board-root {
  --bg: #0B0B0F;
  --surface: #15151B;
  --surface-raised: #1D1D25;
  --border: #2A2A34;
  --text-primary: #F2F2F5;
  --text-secondary: #8B8B96;
  --accent-cyan: #25F4EE;
  --accent-pink: #FE2C55;
  --green: #3DDC84;
  --red: #FF4757;
  font-family: 'Inter', system-ui, sans-serif;
  background: radial-gradient(circle at 10% -10%, #17141f 0%, #0B0B0F 45%), var(--bg);
  color: var(--text-primary);
  min-height: 100vh;
  padding: 28px 32px 40px;
  box-sizing: border-box;
}
.board-root * { box-sizing: border-box; }

.board-header { display: flex; align-items: center; justify-content: space-between; margin-bottom: 22px; }
.header-left { display: flex; align-items: center; gap: 10px; }
.brand-mark { width: 30px; height: 30px; border-radius: 9px; background: linear-gradient(135deg, var(--accent-cyan), var(--accent-pink)); display: flex; align-items: center; justify-content: center; font-size: 15px; color: #0B0B0F; font-weight: 700; }
.brand-name { font-family: 'Space Grotesk', sans-serif; font-weight: 600; font-size: 15px; color: var(--text-primary); }
.header-center { font-family: 'Space Grotesk', sans-serif; font-weight: 600; font-size: 15px; color: var(--text-secondary); }
.header-right { display: flex; align-items: center; gap: 14px; }
.header-date { font-size: 13px; color: var(--text-secondary); }
.sync-badge { display: flex; align-items: center; gap: 6px; font-size: 11.5px; color: var(--text-secondary); font-weight: 600; padding: 5px 10px; border-radius: 999px; border: 1px solid var(--border); transition: all 0.3s ease; }
.sync-badge-pulse { border-color: rgba(61,220,132,0.5); background: rgba(61,220,132,0.06); }
.sync-dot { width: 6px; height: 6px; border-radius: 50%; background: var(--green); box-shadow: 0 0 6px rgba(61,220,132,0.7); animation: pulseDot 2s ease-in-out infinite; }
@keyframes pulseDot { 0%, 100% { opacity: 1; } 50% { opacity: 0.4; } }

.summary-strip { display: flex; align-items: baseline; gap: 18px; margin-bottom: 22px; }
.summary-count { display: flex; align-items: baseline; gap: 6px; }
.summary-count-num { font-family: 'Space Grotesk', sans-serif; font-size: 34px; font-weight: 700; background: linear-gradient(135deg, var(--accent-cyan), var(--accent-pink)); -webkit-background-clip: text; background-clip: text; color: transparent; }
.summary-count-den { font-size: 15px; color: var(--text-secondary); font-weight: 500; }
.summary-dots { display: flex; gap: 7px; }
.dot { width: 10px; height: 10px; border-radius: 50%; transition: all 0.25s ease; }
.dot-off { background: var(--border); }
.dot-on { background: var(--green); box-shadow: 0 0 8px rgba(61,220,132,0.6); }

.account-grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 16px; margin-bottom: 28px; }
@media (max-width: 1150px) { .account-grid { grid-template-columns: repeat(2, 1fr); } }
@media (max-width: 620px) { .account-grid { grid-template-columns: 1fr; } }

.account-card { background: var(--surface); border: 1px solid var(--border); border-radius: 16px; padding: 18px; display: flex; flex-direction: column; gap: 14px; position: relative; transition: all 0.2s ease; }
.account-card.account-dragover { border-color: var(--accent-cyan); box-shadow: 0 0 0 3px rgba(37,244,238,0.12); }
.account-card.account-posted { opacity: 0.72; }

.account-header { display: flex; align-items: center; }
.account-id { display: flex; flex-direction: column; gap: 2px; width: 100%; }
.account-name-edit { background: none; border: none; padding: 1px 0; cursor: pointer; border-bottom: 1px dashed transparent; width: fit-content; color: var(--text-primary); font-family: 'Space Grotesk', sans-serif; font-weight: 600; font-size: 14.5px; }
.account-name-edit:hover { border-bottom-color: var(--text-secondary); }
.name-input { background: var(--surface-raised); border: 1px solid var(--accent-cyan); border-radius: 6px; color: var(--text-primary); font-family: 'Space Grotesk', sans-serif; font-weight: 600; font-size: 14.5px; padding: 3px 7px; width: 100%; }
.account-handle { font-size: 12.5px; color: var(--text-secondary); }

.account-format-zone { min-height: 92px; display: flex; }
.drop-empty { flex: 1; border: 1.5px dashed var(--border); border-radius: 12px; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 3px; padding: 16px 10px; }
.drop-empty-hint { border-color: rgba(37,244,238,0.45); background: rgba(37,244,238,0.04); }
.drop-empty-title { font-size: 12.5px; color: var(--text-secondary); font-weight: 500; }
.drop-empty-sub { font-size: 11.5px; color: #55555f; }

.account-meta-row { display: flex; align-items: flex-end; justify-content: space-between; gap: 10px; }
.meta-label { font-size: 10.5px; text-transform: uppercase; color: #61616c; margin-bottom: 4px; font-weight: 600; }
.post-time-value { background: none; border: none; color: var(--text-primary); font-family: 'JetBrains Mono', monospace; font-size: 16px; font-weight: 600; cursor: pointer; padding: 2px 0; border-bottom: 1px dashed transparent; }
.post-time-value:hover { border-bottom-color: var(--text-secondary); }
.time-input { background: var(--surface-raised); border: 1px solid var(--border); border-radius: 7px; color: var(--text-primary); font-family: 'JetBrains Mono', monospace; font-size: 14px; padding: 4px 6px; }
.countdown-block { text-align: right; }
.countdown-value { font-family: 'JetBrains Mono', monospace; font-size: 13.5px; font-weight: 600; }
.countdown-green { color: var(--green); }
.countdown-red { color: var(--red); }
.countdown-posted { font-family: 'JetBrains Mono', monospace; font-size: 12.5px; color: var(--green); font-weight: 600; }

.posted-check-row { display: flex; align-items: center; gap: 9px; cursor: pointer; padding-top: 10px; border-top: 1px solid var(--border); }
.posted-check-row input { display: none; }
.checkbox-custom { width: 18px; height: 18px; border-radius: 5px; border: 1.5px solid var(--border); display: inline-flex; align-items: center; justify-content: center; transition: all 0.18s ease; }
.posted-check-row input:checked + .checkbox-custom { background: var(--green); border-color: var(--green); box-shadow: 0 0 0 4px rgba(61,220,132,0.15); }
.posted-check-row input:checked + .checkbox-custom::after { content: '\\2713'; color: #05130b; font-size: 12px; font-weight: 700; }
.posted-check-label { font-size: 13px; color: var(--text-secondary); font-weight: 500; }

.sticky { position: relative; min-width: 128px; background: var(--sticky-bg); border: 1px solid var(--sticky-edge); border-radius: 10px 10px 10px 2px; padding: 14px 26px 14px 14px; cursor: grab; transform: rotate(var(--sticky-rot)); transition: transform 0.18s ease, box-shadow 0.18s ease; box-shadow: 0 3px 10px rgba(0,0,0,0.35); flex: 1; }
.sticky:hover { transform: rotate(0deg) translateY(-2px); box-shadow: 0 8px 18px rgba(0,0,0,0.45); }
.sticky-selected { outline: 2px solid var(--accent-cyan); outline-offset: 2px; }
.sticky-pin { position: absolute; top: 6px; left: 10px; width: 6px; height: 6px; border-radius: 50%; background: var(--sticky-edge); }
.sticky-label { font-family: 'Space Grotesk', sans-serif; font-weight: 600; font-size: 13px; color: var(--sticky-text); word-break: break-word; }
.sticky-menu-btn { position: absolute; top: 4px; right: 4px; background: none; border: none; color: var(--sticky-text); opacity: 0.55; font-size: 15px; cursor: pointer; width: 20px; height: 20px; }
.sticky-remove { position: absolute; bottom: 4px; right: 4px; background: rgba(0,0,0,0.25); border: none; color: var(--sticky-text); font-size: 13px; cursor: pointer; width: 18px; height: 18px; border-radius: 50%; }
.sticky-menu { position: absolute; top: 26px; right: 4px; background: var(--surface-raised); border: 1px solid var(--border); border-radius: 9px; overflow: hidden; z-index: 20; display: flex; flex-direction: column; }
.sticky-menu button { background: none; border: none; padding: 6px 12px; color: var(--text-primary); font-size: 12px; cursor: pointer; text-align: left; }
.sticky-menu button:hover { background: rgba(255,255,255,0.06); }
.sticky-menu button.danger { color: var(--red); }

.inventory-dock { background: var(--surface); border: 1px solid var(--border); border-radius: 16px; padding: 18px 22px; transition: border-color 0.2s ease; }
.inventory-dock-hint { border-color: rgba(37,244,238,0.4); }
.inventory-header { display: flex; align-items: center; justify-content: space-between; margin-bottom: 14px; }
.inventory-title { font-family: 'Space Grotesk', sans-serif; font-size: 12px; font-weight: 700; letter-spacing: 0.8px; color: var(--text-secondary); }
.new-sticky-btn { background: var(--surface-raised); border: 1px solid var(--border); border-radius: 8px; color: var(--text-primary); font-size: 12.5px; font-weight: 600; padding: 6px 12px; cursor: pointer; }
.new-sticky-btn:hover { border-color: var(--accent-cyan); color: var(--accent-cyan); }
.inventory-row { display: flex; flex-wrap: wrap; gap: 12px; min-height: 52px; align-items: center; }
.inventory-empty { padding: 20px; text-align: center; }
.inventory-empty-title { color: var(--text-secondary); margin-bottom: 10px; font-size: 13px; }
.inventory-empty-cta { background: var(--accent-cyan); color: #0B0B0F; border: none; padding: 8px 14px; border-radius: 8px; font-weight: 600; cursor: pointer; }
.inventory-all-assigned { font-size: 13px; color: var(--text-secondary); }

.modal-overlay { position: fixed; inset: 0; background: rgba(0,0,0,0.7); display: flex; align-items: center; justify-content: center; z-index: 100; backdrop-filter: blur(4px); }
.modal-panel { background: var(--surface-raised); border: 1px solid var(--border); border-radius: 16px; padding: 22px; width: 340px; max-width: 90vw; }
.modal-title { font-family: 'Space Grotesk', sans-serif; font-weight: 700; font-size: 16px; margin-bottom: 14px; }
.modal-field-label { font-size: 11.5px; text-transform: uppercase; color: var(--text-secondary); margin-bottom: 6px; font-weight: 600; }
.modal-input { width: 100%; background: var(--surface); border: 1px solid var(--border); border-radius: 8px; color: var(--text-primary); padding: 8px 10px; font-size: 14px; margin-bottom: 18px; }
.modal-input:focus { border-color: var(--accent-cyan); outline: none; }
.modal-confirm-text { font-size: 13.5px; color: var(--text-secondary); margin-bottom: 18px; line-height: 1.4; }
.modal-actions { display: flex; justify-content: flex-end; gap: 10px; }
.btn-ghost { background: none; border: none; color: var(--text-secondary); padding: 8px 12px; cursor: pointer; font-size: 13px; }
.btn-primary { background: var(--accent-cyan); color: #0B0B0F; border: none; border-radius: 8px; padding: 8px 14px; font-weight: 600; cursor: pointer; font-size: 13px; }
.btn-danger { background: var(--red); color: #FFF; border: none; border-radius: 8px; padding: 8px 14px; font-weight: 600; cursor: pointer; font-size: 13px; }

.toast-stack { position: fixed; bottom: 20px; right: 20px; z-index: 200; display: flex; flex-direction: column; gap: 8px; }
.toast { background: var(--surface-raised); border: 1px solid var(--border); color: var(--text-primary); padding: 10px 16px; border-radius: 10px; font-size: 13px; box-shadow: 0 4px 14px rgba(0,0,0,0.4); cursor: pointer; animation: slideUp 0.2s ease; }
.toast-success { border-color: var(--green); }
.toast-danger { border-color: var(--red); }
@keyframes slideUp { from { transform: translateY(10px); opacity: 0; } to { transform: translateY(0); opacity: 1; } }
`;
