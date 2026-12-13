(() => {
  "use strict";
  const { el, iso } = window.FinView;
  const dialog = document.getElementById("chat-history-dialog");
  const list = document.getElementById("chat-history-list");
  const status = document.getElementById("chat-history-status");
  const key = "fingraph.research-conversations.v1";
  const maxSessions = 12, maxTurns = 16, maxSize = 1_500_000;

  function validSession(session) {
    return typeof session?.id === "string" && typeof session.revision === "string" &&
      typeof session.title === "string" && iso(session.day) &&
      (session.mode === "archive" || session.mode === "model") &&
      Array.isArray(session.turns) && session.turns.length > 0 && session.turns.length <= maxTurns &&
      session.turns.every(turn => {
        const req = turn?.req, payload = turn?.payload;
        return typeof req?.label === "string" && req.body?.as_of === session.day &&
          payload?.as_of === session.day && (req.inspect === true ? typeof req.body.tool === "string" :
            req.inspect === false && typeof payload.answer === "string");
      });
  }

  function read() {
    const raw = localStorage.getItem(key);
    if (!raw || raw.length > maxSize) return [];
    let sessions;
    try { sessions = JSON.parse(raw); }
    catch { return []; }
    return Array.isArray(sessions) ? sessions.filter(validSession).slice(0, maxSessions) : [];
  }

  function save(previous, turn, context, mode, title) {
    const session = {
      id: previous?.id ?? crypto.randomUUID(),
      revision: crypto.randomUUID(),
      title: previous?.title ?? title.replace(/\s+/g, " ").slice(0, 72),
      day: turn.payload.as_of,
      mode,
      context,
      turns: [...(previous?.turns ?? []), turn].slice(-maxTurns),
    };
    try {
      const sessions = read();
      // A conversation resumed or removed in another tab has its own history.
      if (previous && !sessions.some(s => s.id === previous.id && s.revision === previous.revision)) {
        session.id = crypto.randomUUID();
      }
      while (session.turns.length > 1 && JSON.stringify([session]).length > maxSize) session.turns.shift();
      const latest = [session, ...sessions.filter(s => s.id !== session.id)].slice(0, maxSessions);
      while (latest.length > 1 && JSON.stringify(latest).length > maxSize) latest.pop();
      const data = JSON.stringify(latest);
      if (data.length <= maxSize) {
        localStorage.setItem(key, data);
        return {session, saved:true};
      }
    } catch {
      // Private browsing, disabled storage or a full quota should not break the current chat.
    }
    return {session, saved:false};
  }

  function open(active, onRestore, onDelete) {
    function show() {
      list.replaceChildren();
      status.textContent = "";
      try {
        const sessions = read();
        if (!sessions.length) status.textContent = "暂无会话。完成一次提问或查证后，就能从这里找回。";
        for (const session of sessions) {
          const row = el("li");
          const restore = el("button", "history-open");
          restore.type = "button";
          restore.append(document.createTextNode(session.title),
            el("span", "", session.day + " · " + (session.mode === "archive" ? "离线查证" : "模型对话")));
          if (active === session.id) restore.setAttribute("aria-current", "true");
          restore.onclick = () => {
            try { if (onRestore(session)) dialog.close(); }
            catch { status.textContent = "这条会话记录无法恢复。"; }
          };
          const remove = el("button", "history-delete", "删除");
          remove.type = "button";
          remove.setAttribute("aria-label", "删除会话 " + session.title);
          remove.onclick = () => {
            if (!confirm("删除这个会话及本地保存的底稿？")) return;
            try {
              localStorage.setItem(key, JSON.stringify(read().filter(s => s.id !== session.id)));
              onDelete(session.id);
              show();
              document.getElementById("close-chat-history").focus();
            } catch {
              status.textContent = "无法删除会话，请检查浏览器存储。";
            }
          };
          row.append(restore, remove);
          list.append(row);
        }
      } catch {
        status.textContent = "无法读取本地会话，请检查浏览器存储。";
      }
    }
    show();
    dialog.showModal();
  }

  document.getElementById("close-chat-history").onclick = () => dialog.close();
  window.FinChatHistory = Object.freeze({save, open});
})();
