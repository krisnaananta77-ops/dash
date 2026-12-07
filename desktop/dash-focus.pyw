"""Dash Focus timer: a borderless, always-on-top circle on the Windows desktop.

Double-click this file to run it (Python 3 with tkinter; no packages to install).
- Click the circle to start or pause.  Drag it to move it.  Right-click for the menu.
- It is the same timer as the Focus timer card in Dash: sign in once (menu > Sign in, email code)
  and it syncs through Supabase like the phone and the browser.  Save time stays on the dashboard.

The timer state matches js/overview.js: {date, secs, since, target}, where `since` and the clock are
"Jakarta seconds" (Unix time + 7 h, the same number nowSecs() gives in the browser).
"""
import json
import os
import threading
import time
import tkinter as tk
import urllib.error
import urllib.parse
import urllib.request
import webbrowser
from tkinter import messagebox, simpledialog

SITE = "https://krisnaananta77-ops.github.io/dash/"
SUPABASE_URL = "https://wqyrnwytqlturixalhcb.supabase.co"  # public, same as js/cloud-config.js
ANON_KEY = "sb_publishable_g-XYRzyINIil7LlFnYnBkg_8i5nfjDS"  # public; row level security guards the data
JAKARTA = 7 * 3600
POLL_SECS = 10

SIZE = 96
KEY = "#010203"  # painted see-through
FILL = "#0c0f14"
RING_IDLE = "#3a3f47"
RING_RUN = "#bfe6f6"
TEXT_IDLE = "#8a9099"
TEXT_RUN = "#ffffff"

HOME = os.path.join(os.environ.get("APPDATA", os.path.expanduser("~")), "DashFocus")
SESSION_FILE = os.path.join(HOME, "session.json")
POS_FILE = os.path.join(HOME, "position.json")
STATE_FILE = os.path.join(HOME, "timer.json")  # last known timer, so it survives a restart while offline


# ------------------------------------------------------------------ clock and timer state (mirrors js/overview.js)

def now_secs():
    secs = int(time.time()) + JAKARTA
    return time.strftime("%Y-%m-%d", time.gmtime(secs)), secs


def fresh_state():
    return {"date": now_secs()[0], "secs": 0, "since": None}


def valid(st):
    return isinstance(st, dict) and isinstance(st.get("date"), str) and isinstance(st.get("secs"), (int, float))


def rollover(st):
    date, secs = now_secs()
    if st["date"] != date:
        st = {**st, "date": date, "secs": 0, "since": secs if st.get("since") is not None else None}
    return st


def elapsed(st):
    since = st.get("since")
    return st["secs"] + (max(0, now_secs()[1] - since) if since is not None else 0)


def compact(total):
    total = max(0, int(total))
    h, m, s = total // 3600, total // 60 % 60, total % 60
    return f"{h}:{m:02d}:{s:02d}" if h else f"{m:02d}:{s:02d}"


# ------------------------------------------------------------------ Supabase (auth + user_state.deep)

def read_json(path):
    try:
        with open(path, encoding="utf-8") as f:
            return json.load(f)
    except (OSError, ValueError):
        return None


def write_json(path, value):
    os.makedirs(HOME, exist_ok=True)
    with open(path, "w", encoding="utf-8") as f:
        json.dump(value, f)


class Cloud:
    def __init__(self):
        self.session = read_json(SESSION_FILE)
        self.lock = threading.Lock()

    def signed_in(self):
        return bool(self.session and self.session.get("access_token"))

    def call(self, path, method="GET", body=None, auth=True, prefer=None):
        def send():
            headers = {"apikey": ANON_KEY, "Content-Type": "application/json"}
            if auth and self.session:
                headers["Authorization"] = "Bearer " + self.session["access_token"]
            if prefer:
                headers["Prefer"] = prefer
            data = json.dumps(body).encode() if body is not None else None
            req = urllib.request.Request(SUPABASE_URL + path, data=data, method=method, headers=headers)
            with urllib.request.urlopen(req, timeout=10) as res:
                raw = res.read()
                return json.loads(raw) if raw else None

        try:
            return send()
        except urllib.error.HTTPError as e:
            if e.code == 401 and auth and self.refresh():
                return send()
            raise

    def refresh(self):
        token = (self.session or {}).get("refresh_token")
        if not token:
            return False
        try:
            j = self.call("/auth/v1/token?grant_type=refresh_token", "POST", {"refresh_token": token}, auth=False)
        except (urllib.error.URLError, OSError):
            return False
        self.keep(j)
        return True

    def keep(self, j):
        self.session = {"access_token": j["access_token"], "refresh_token": j["refresh_token"],
                        "email": (j.get("user") or {}).get("email", "")}
        write_json(SESSION_FILE, self.session)

    def send_code(self, email):
        self.call("/auth/v1/otp", "POST", {"email": email, "create_user": True}, auth=False)

    def verify(self, email, answer):
        """answer is the 6-digit code, or the sign-in link from the email (copied, not opened)."""
        link = urllib.parse.urlparse(answer)
        token = urllib.parse.parse_qs(link.query).get("token", [""])[0]
        if token:
            kind = urllib.parse.parse_qs(link.query).get("type", ["magiclink"])[0]
            body = {"type": kind, "token_hash": token}
        else:
            body = {"type": "email", "email": email, "token": answer}
        self.keep(self.call("/auth/v1/verify", "POST", body, auth=False))

    def sign_out(self):
        self.session = None
        try:
            os.remove(SESSION_FILE)
        except OSError:
            pass

    def get_deep(self):
        rows = self.call("/rest/v1/user_state?select=deep") or []
        return rows[0].get("deep") if rows else None

    def put_deep(self, deep):
        # Upsert with only the deep column, so the planner column is left as it is.
        self.call("/rest/v1/user_state?on_conflict=user_id", "POST", {"deep": deep},
                  prefer="resolution=merge-duplicates,return=minimal")


# ------------------------------------------------------------------ the circle

class Circle:
    def __init__(self):
        self.cloud = Cloud()
        saved = read_json(STATE_FILE)
        self.st = saved if valid(saved) else fresh_state()
        self.local_change = 0.0  # when this window last changed the timer; a pull right after it is ignored
        self.note = ""

        self.root = root = tk.Tk()
        root.title("Dash Focus timer")
        root.overrideredirect(True)
        root.attributes("-topmost", True)
        root.attributes("-transparentcolor", KEY)
        root.configure(bg=KEY)
        x, y = self.start_position()
        root.geometry(f"{SIZE}x{SIZE}+{x}+{y}")

        self.cv = cv = tk.Canvas(root, width=SIZE, height=SIZE, bg=KEY, highlightthickness=0, bd=0)
        cv.pack()
        self.ring = cv.create_oval(2, 2, SIZE - 2, SIZE - 2, fill=FILL, outline=RING_IDLE, width=2)
        self.text = cv.create_text(SIZE / 2, SIZE / 2, text="00:00", fill=TEXT_IDLE, font=("Segoe UI Light", 17))

        cv.bind("<ButtonPress-1>", self.press)
        cv.bind("<B1-Motion>", self.drag)
        cv.bind("<ButtonRelease-1>", self.release)
        cv.bind("<Button-3>", self.menu)
        self.drag_from = None
        self.moved = False

        self.paint()
        self.pull_loop()

    # --- position
    def start_position(self):
        p = read_json(POS_FILE)
        sw, sh = self.root.winfo_screenwidth(), self.root.winfo_screenheight()
        if p and 0 <= p.get("x", -1) <= sw - SIZE and 0 <= p.get("y", -1) <= sh - SIZE:
            return p["x"], p["y"]
        return sw - SIZE - 24, 24

    def press(self, e):
        self.drag_from = (e.x_root - self.root.winfo_x(), e.y_root - self.root.winfo_y(), e.x_root, e.y_root)
        self.moved = False

    def drag(self, e):
        if not self.drag_from:
            return
        ox, oy, sx, sy = self.drag_from
        if abs(e.x_root - sx) + abs(e.y_root - sy) > 4:
            self.moved = True
        if self.moved:
            self.root.geometry(f"+{e.x_root - ox}+{e.y_root - oy}")

    def release(self, _e):
        if self.moved:
            write_json(POS_FILE, {"x": self.root.winfo_x(), "y": self.root.winfo_y()})
        else:
            self.toggle()
        self.drag_from = None

    # --- timer
    def toggle(self):
        st = rollover(self.st)
        if st.get("since") is None:
            st = {**st, "since": now_secs()[1]}
        else:
            st = {**st, "secs": elapsed(st), "since": None}
        self.st = st
        self.local_change = time.time()
        write_json(STATE_FILE, st)
        self.paint()
        self.push()

    def paint(self):
        self.st = rollover(self.st)
        running = self.st.get("since") is not None
        self.cv.itemconfigure(self.text, text=self.note or compact(elapsed(self.st)),
                              fill=TEXT_RUN if running else TEXT_IDLE,
                              font=("Segoe UI", 10) if self.note else ("Segoe UI Light", 17))
        self.cv.itemconfigure(self.ring, outline=RING_RUN if running else RING_IDLE)
        self.root.after(1000 - int(time.time() * 1000) % 1000 + 5, self.paint)

    # --- sync (network work runs off the UI thread)
    def push(self):
        if not self.cloud.signed_in():
            return
        st = dict(self.st)
        threading.Thread(target=self._push, args=(st,), daemon=True).start()

    def _push(self, st):
        try:
            self.cloud.put_deep(st)
            self.root.after(0, self.set_note, "")
        except (urllib.error.URLError, OSError):
            self.root.after(0, self.set_note, "offline")

    def pull_loop(self):
        if self.cloud.signed_in():
            threading.Thread(target=self._pull, daemon=True).start()
        self.root.after(POLL_SECS * 1000, self.pull_loop)

    def _pull(self):
        asked = time.time()
        try:
            deep = self.cloud.get_deep()
        except (urllib.error.URLError, OSError):
            self.root.after(0, self.set_note, "offline")
            return
        self.root.after(0, self.apply_remote, deep, asked)

    def apply_remote(self, deep, asked):
        self.set_note("")
        # A click here after the pull started wins; the next pull brings the server back in step.
        if asked < self.local_change + 2 or not valid(deep):
            return
        self.st = deep
        write_json(STATE_FILE, deep)

    def set_note(self, note):
        self.note = note

    # --- menu
    def menu(self, e):
        m = tk.Menu(self.root, tearoff=0)
        m.add_command(label="Open Dash (save time)", command=lambda: webbrowser.open(SITE))
        if self.cloud.signed_in():
            m.add_command(label=f"Sign out {self.cloud.session.get('email', '')}".strip(), command=self.sign_out)
        else:
            m.add_command(label="Sign in to sync…", command=self.sign_in)
        m.add_separator()
        m.add_command(label="Quit", command=self.root.destroy)
        m.tk_popup(e.x_root, e.y_root)

    def sign_in(self):
        email = simpledialog.askstring("Sign in", "Email you use in Dash:", parent=self.root)
        if not email:
            return
        try:
            self.cloud.send_code(email.strip())
        except (urllib.error.URLError, OSError) as err:
            messagebox.showerror("Sign in", f"Could not send the code: {err}", parent=self.root)
            return
        code = simpledialog.askstring(
            "Sign in",
            f"Email sent to {email.strip()}.\n\n"
            "Right-click the sign-in link in it, choose Copy link,\n"
            "and paste it here (do not open it). A 6-digit code works too.",
            parent=self.root)
        if not code:
            return
        try:
            self.cloud.verify(email.strip(), code.strip())
        except (urllib.error.URLError, OSError) as err:
            messagebox.showerror("Sign in", f"That link or code did not work (a link works once, and only if it was not opened): {err}", parent=self.root)
            return
        self.local_change = 0
        threading.Thread(target=self._pull, daemon=True).start()

    def sign_out(self):
        self.cloud.sign_out()
        self.st = fresh_state()


if __name__ == "__main__":
    Circle().root.mainloop()
